'use strict';

const path = require('path');
const fs = require('fs/promises');
const { pathToFileURL } = require('url');

const SERVER_MODULES = path.resolve(__dirname, '../../../server/node_modules');

async function loadDrivers() {
  const mongoose = require(path.join(SERVER_MODULES, 'mongoose'));
  const bson = require(path.join(SERVER_MODULES, 'bson'));
  return { MongoClient: mongoose.mongo.MongoClient, EJSON: bson.EJSON };
}

function redactUri(uri) {
  return String(uri || '').replace(/\/\/([^:@/]+):([^@/]+)@/, '//$1:[REDACTED]@');
}

async function connect(uri, dbName) {
  const { MongoClient } = await loadDrivers();
  const client = new MongoClient(uri, { serverSelectionTimeoutMS: 5000 });
  await client.connect();
  return { client, db: client.db(dbName) };
}

/** Dump every collection as newline-delimited Extended JSON. */
async function dumpMongo({ uri, dbName, outputDir, logger = console }) {
  const { client, db } = await connect(uri, dbName);
  const { EJSON } = await loadDrivers();
  const target = path.join(outputDir, 'mongo');
  await fs.mkdir(target, { recursive: true });
  const collections = {};
  try {
    const infos = await db.listCollections().toArray();
    for (const info of infos) {
      if (info.name.startsWith('system.')) continue;
      // eslint-disable-next-line no-await-in-loop
      const cursor = db.collection(info.name).find({}).batchSize(500);
      const file = path.join(target, `${Buffer.from(info.name).toString('hex')}.jsonl`);
      const handle = await fs.open(file, 'w', 0o600);
      let count = 0;
      try {
        for await (const doc of cursor) {
          await handle.write(`${EJSON.stringify(doc)}\n`);
          count += 1;
        }
      } finally {
        await handle.close();
      }
      collections[info.name] = { count, file: path.join('mongo', path.basename(file)) };
      logger.log?.(`  dumped ${info.name}: ${count} documents`);
    }
  } finally {
    await client.close();
  }
  logger.log?.(`MongoDB dump complete (${redactUri(uri)})`);
  return collections;
}

/** Restore collections from Extended JSON files. Does not delete by default. */
async function restoreMongo({ uri, dbName, inputDir, drop = false, logger = console }) {
  const { client, db } = await connect(uri, dbName);
  const { EJSON } = await loadDrivers();
  const source = path.join(inputDir, 'mongo');
  const restored = {};
  try {
    const names = await fs.readdir(source);
    for (const file of names.filter((name) => name.endsWith('.jsonl'))) {
      const collectionName = Buffer.from(file.replace(/\.jsonl$/, ''), 'hex').toString('utf8');
      const collection = db.collection(collectionName);
      if (drop) await collection.deleteMany({});
      else if (await collection.countDocuments({}, { limit: 1 })) {
        throw new Error(`Collection ${collectionName} is not empty; re-run with --drop to replace it`);
      }
      const text = await fs.readFile(path.join(source, file), 'utf8');
      const docs = text.split('\n').filter(Boolean).map((line) => EJSON.parse(line));
      for (let i = 0; i < docs.length; i += 500) {
        // eslint-disable-next-line no-await-in-loop
        await collection.insertMany(docs.slice(i, i + 500), { ordered: true });
      }
      restored[collectionName] = docs.length;
      logger.log?.(`  restored ${collectionName}: ${docs.length} documents`);
    }
  } finally {
    await client.close();
  }
  return restored;
}

module.exports = { dumpMongo, restoreMongo, redactUri };
