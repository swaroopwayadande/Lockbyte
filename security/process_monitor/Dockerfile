FROM python:3.12-slim
WORKDIR /app
RUN pip install --no-cache-dir PyYAML psutil
COPY security/process_monitor/requirements.txt ./requirements.txt
COPY security/process_monitor/lockbyte_process_monitor.py ./
COPY security/process_monitor/collectors ./collectors
COPY security/process_monitor/detectors ./detectors
COPY security/process_monitor/reporters ./reporters
COPY security/process_monitor/rules ./rules
COPY security/process_monitor/config.yaml ./config.yaml
ENV PROCESS_MONITOR_SOCKET=/run/lockbyte/monitor.sock
ENV PYTHONUNBUFFERED=1
CMD ["python3", "lockbyte_process_monitor.py", "start", "--foreground", "--config", "/app/config.yaml"]
