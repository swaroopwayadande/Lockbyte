'use strict';

/**
 * Central file-type registry.
 *
 * An extension is never proof of content: every entry declares the MIME types
 * that `file-type` (magic-byte detection) is allowed to report, whether the
 * format is plain text, whether a browser may render it inline, and whether it
 * is considered active or high-risk content.
 *
 * Categories can be enabled or disabled by an administrator through
 * FILE_TYPE_CATEGORIES. High-risk formats are additionally gated behind
 * HIGH_RISK_FILES_ENABLED so they are off by default.
 */

const CATEGORIES = ['documents', 'images', 'audio', 'video', 'archives', 'code', 'high-risk'];

const TYPES = {};

function add(extensions, category, options = {}) {
  for (const extension of extensions) {
    TYPES[extension] = {
      extension,
      category,
      // MIME values accepted from magic-byte detection. Empty means the
      // format is validated as UTF-8 text instead.
      magic: options.magic || [],
      // MIME values accepted from the browser. Generic values are always
      // accepted because browsers frequently send application/octet-stream.
      declared: options.declared || options.magic || [],
      text: Boolean(options.text),
      preview: options.preview || 'download',
      active: Boolean(options.active),
      highRisk: category === 'high-risk',
      warning: options.warning || null,
      label: options.label || extension.toUpperCase(),
    };
  }
}

// Category A - documents
add(['pdf'], 'documents', { magic: ['application/pdf'], declared: ['application/pdf'], preview: 'inline', label: 'PDF' });
add(['doc'], 'documents', { magic: ['application/x-cfb', 'application/msword'], declared: ['application/msword'], label: 'Word document' });
add(['docx'], 'documents', { magic: ['application/vnd.openxmlformats-officedocument.wordprocessingml.document'], label: 'Word document' });
add(['xls'], 'documents', { magic: ['application/x-cfb', 'application/vnd.ms-excel'], declared: ['application/vnd.ms-excel'], label: 'Excel spreadsheet' });
add(['xlsx'], 'documents', { magic: ['application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'], label: 'Excel spreadsheet' });
add(['ppt'], 'documents', { magic: ['application/x-cfb', 'application/vnd.ms-powerpoint'], declared: ['application/vnd.ms-powerpoint'], label: 'PowerPoint presentation' });
add(['pptx'], 'documents', { magic: ['application/vnd.openxmlformats-officedocument.presentationml.presentation'], label: 'PowerPoint presentation' });
add(['odt'], 'documents', { magic: ['application/vnd.oasis.opendocument.text'], label: 'OpenDocument text' });
add(['ods'], 'documents', { magic: ['application/vnd.oasis.opendocument.spreadsheet'], label: 'OpenDocument spreadsheet' });
add(['odp'], 'documents', { magic: ['application/vnd.oasis.opendocument.presentation'], label: 'OpenDocument presentation' });
add(['rtf'], 'documents', { magic: ['application/rtf', 'text/rtf'], text: true, label: 'Rich text' });
add(['txt'], 'documents', { text: true, preview: 'inline', label: 'Text' });
add(['md', 'markdown'], 'documents', { text: true, preview: 'download', label: 'Markdown' });
add(['csv'], 'documents', { text: true, preview: 'download', label: 'CSV' });
add(['json'], 'documents', { text: true, preview: 'download', label: 'JSON' });
add(['xml'], 'documents', { text: true, preview: 'download', label: 'XML' });
add(['yaml', 'yml'], 'documents', { text: true, preview: 'download', label: 'YAML' });

// Category B - images. SVG is active content and is download-only.
add(['jpg', 'jpeg'], 'images', { magic: ['image/jpeg'], preview: 'inline', label: 'JPEG image' });
add(['png'], 'images', { magic: ['image/png'], preview: 'inline', label: 'PNG image' });
add(['gif'], 'images', { magic: ['image/gif'], preview: 'inline', label: 'GIF image' });
add(['webp'], 'images', { magic: ['image/webp'], preview: 'inline', label: 'WebP image' });
add(['bmp'], 'images', { magic: ['image/bmp'], preview: 'inline', label: 'Bitmap image' });
add(['tiff', 'tif'], 'images', { magic: ['image/tiff'], preview: 'inline', label: 'TIFF image' });
add(['ico'], 'images', { magic: ['image/x-icon', 'image/vnd.microsoft.icon'], preview: 'inline', label: 'Icon' });
add(['avif'], 'images', { magic: ['image/avif'], preview: 'inline', label: 'AVIF image' });
add(['heic', 'heif'], 'images', { magic: ['image/heic', 'image/heic-sequence', 'image/heif', 'image/heif-sequence'], preview: 'inline', label: 'HEIC image' });
add(['svg'], 'images', {
  magic: ['image/svg+xml', 'application/xml', 'text/xml'],
  text: true,
  preview: 'download',
  active: true,
  warning: 'SVG can contain active content. Lockbyte stores it as a download-only file and never renders it inline.',
  label: 'SVG image',
});

// Category C - audio
add(['mp3'], 'audio', { magic: ['audio/mpeg'], preview: 'inline', label: 'MP3 audio' });
add(['wav'], 'audio', { magic: ['audio/wav', 'audio/x-wav'], preview: 'inline', label: 'WAV audio' });
add(['ogg', 'oga'], 'audio', { magic: ['audio/ogg', 'application/ogg', 'audio/ogg; codecs=opus'], preview: 'inline', label: 'OGG audio' });
add(['flac'], 'audio', { magic: ['audio/flac', 'audio/x-flac'], preview: 'inline', label: 'FLAC audio' });
add(['aac'], 'audio', { magic: ['audio/aac'], preview: 'inline', label: 'AAC audio' });
add(['m4a'], 'audio', { magic: ['audio/mp4'], preview: 'inline', label: 'M4A audio' });
add(['wma'], 'audio', { magic: ['audio/x-ms-wma', 'video/x-ms-asf'], customMagic: 'asf', preview: 'inline', label: 'WMA audio' });
add(['opus'], 'audio', { magic: ['audio/ogg', 'audio/opus', 'audio/ogg; codecs=opus'], preview: 'inline', label: 'Opus audio' });

// Category D - video
add(['mp4', 'm4v'], 'video', { magic: ['video/mp4'], preview: 'inline', label: 'MP4 video' });
add(['mkv'], 'video', { magic: ['video/matroska', 'video/x-matroska'], preview: 'inline', label: 'Matroska video' });
add(['avi'], 'video', { magic: ['video/x-msvideo', 'video/avi'], customMagic: 'avi', preview: 'inline', label: 'AVI video' });
add(['mov'], 'video', { magic: ['video/quicktime'], preview: 'inline', label: 'QuickTime video' });
add(['webm'], 'video', { magic: ['video/webm'], preview: 'inline', label: 'WebM video' });
add(['mpeg', 'mpg'], 'video', { magic: ['video/mpeg'], preview: 'inline', label: 'MPEG video' });
add(['3gp'], 'video', { magic: ['video/3gpp', 'video/3gpp2'], preview: 'inline', label: '3GP video' });

// Category E - archives
add(['zip'], 'archives', { magic: ['application/zip', 'application/x-zip-compressed'], preview: 'none', label: 'ZIP archive' });
add(['7z'], 'archives', { magic: ['application/x-7z-compressed'], preview: 'none', label: '7-Zip archive' });
add(['tar'], 'archives', { magic: ['application/x-tar'], preview: 'none', label: 'TAR archive' });
add(['gz'], 'archives', { magic: ['application/gzip', 'application/x-gzip'], preview: 'none', label: 'Gzip archive' });
add(['tgz'], 'archives', { magic: ['application/gzip', 'application/x-gzip'], preview: 'none', label: 'Compressed TAR archive' });
add(['bz2'], 'archives', { magic: ['application/x-bzip2'], preview: 'none', label: 'Bzip2 archive' });
add(['xz'], 'archives', { magic: ['application/x-xz'], preview: 'none', label: 'XZ archive' });

// Category F - source code and development files. Never executed or rendered.
add(
  ['py', 'js', 'jsx', 'ts', 'tsx', 'html', 'htm', 'css', 'scss', 'java', 'c', 'cpp', 'h', 'hpp',
    'go', 'rs', 'php', 'rb', 'sh', 'bash', 'ps1', 'sql', 'ipynb', 'toml', 'ini', 'conf', 'log'],
  'code',
  { text: true, preview: 'download', active: true, label: 'Source code' }
);
// .env.example is a special dotfile, handled by extensionOf().
add(['env.example'], 'code', { text: true, preview: 'download', active: true, label: 'Environment example' });

// Category G - optional high-risk formats. Disabled unless explicitly enabled.
add(['exe'], 'high-risk', { magic: ['application/x-msdownload', 'application/vnd.microsoft.portable-executable'], preview: 'none', active: true, label: 'Windows executable' });
add(['dll'], 'high-risk', { magic: ['application/x-msdownload', 'application/vnd.microsoft.portable-executable'], preview: 'none', active: true, label: 'Windows library' });
add(['so'], 'high-risk', { magic: ['application/x-elf', 'application/x-sharedlib'], preview: 'none', active: true, label: 'Shared library' });
add(['bin'], 'high-risk', { magic: [], preview: 'none', active: true, label: 'Binary file' });
add(['iso'], 'high-risk', { magic: ['application/x-iso9660-image'], preview: 'none', active: true, label: 'ISO image' });
add(['dmg'], 'high-risk', { magic: ['application/x-apple-diskimage'], preview: 'none', active: true, label: 'macOS disk image' });
add(['apk'], 'high-risk', { magic: ['application/vnd.android.package-archive', 'application/zip'], preview: 'none', active: true, label: 'Android package' });
add(['deb'], 'high-risk', { magic: ['application/vnd.debian.binary-package', 'application/x-debian-package', 'application/x-archive'], customMagic: 'ar', preview: 'none', active: true, label: 'Debian package' });
add(['rpm'], 'high-risk', { magic: ['application/x-rpm'], preview: 'none', active: true, label: 'RPM package' });
add(['jar'], 'high-risk', { magic: ['application/java-archive', 'application/zip'], preview: 'none', active: true, label: 'Java archive' });
add(['class'], 'high-risk', { magic: ['application/java-vm'], preview: 'none', active: true, label: 'Java class' });

// Formats that need a manual signature check because file-type does not know
// them (or knows them under several names).
const CUSTOM_MAGIC = {
  asf: (buf) => buf.length >= 16 && buf.subarray(0, 16).equals(Buffer.from('3026b2758e66cf11a6d900aa0062ce6c', 'hex')),
  avi: (buf) => buf.length >= 12 && buf.subarray(0, 4).toString('ascii') === 'RIFF' && buf.subarray(8, 12).toString('ascii') === 'AVI ',
  ar: (buf) => buf.length >= 8 && buf.subarray(0, 8).toString('ascii') === '!<arch>\n',
};

const DEFAULT_CATEGORIES = ['documents', 'images', 'audio', 'video', 'archives', 'code'];

function normalizeExtension(extension) {
  return String(extension || '').replace(/^\./, '').toLowerCase();
}

/** Return the extension, including the special .env.example dotfile. */
function extensionOf(filename) {
  const lower = String(filename || '').toLowerCase();
  if (lower === '.env.example' || lower.endsWith('/.env.example') || lower.endsWith('\\.env.example')) return 'env.example';
  const match = /\.([a-z0-9]+)$/i.exec(lower);
  return match ? match[1] : '';
}

function metaFor(extension) {
  return TYPES[normalizeExtension(extension)] || null;
}

function extensionsForCategories(categories) {
  const enabled = new Set(categories);
  return Object.values(TYPES).filter((type) => enabled.has(type.category)).map((type) => type.extension);
}

function categoryIsEnabled(category, categories) {
  if (category === 'high-risk') return categories.includes('high-risk');
  return categories.includes(category);
}

module.exports = {
  CATEGORIES,
  DEFAULT_CATEGORIES,
  TYPES,
  CUSTOM_MAGIC,
  normalizeExtension,
  extensionOf,
  metaFor,
  extensionsForCategories,
  categoryIsEnabled,
};
