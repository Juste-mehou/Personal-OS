# Built by cloud/voice/setup.sh, which puts the app's files in app/ first.
FROM node:22-slim
WORKDIR /job
COPY package.json package-lock.json ./
RUN ONNXRUNTIME_NODE_INSTALL_CUDA=skip ONNXRUNTIME_NODE_INSTALL=skip npm ci --omit=dev && rm -rf node_modules/onnxruntime-node/bin/napi-v*/darwin node_modules/onnxruntime-node/bin/napi-v*/win32 node_modules/onnxruntime-node/bin/napi-v*/linux/arm64
COPY *.mjs ./
COPY app ./app
USER node
CMD ["node","job.mjs"]
