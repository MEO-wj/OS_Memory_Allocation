# 演示网页镜像：纯静态站点，用 nginx 提供服务
# 构建：docker build -t os-memory-alloc-demo .
# 运行：docker run --rm -p 8080:80 os-memory-alloc-demo

FROM nginx:1.27-alpine

LABEL org.opencontainers.image.title="连续内存分配与碎片问题验证" \
      org.opencontainers.image.description="题目五演示网页：首次适应 / 最佳适应对照模拟" \
      org.opencontainers.image.licenses="MIT"

# 站点配置（gzip、缓存、健康检查路径）
COPY docker/nginx.conf /etc/nginx/conf.d/default.conf

# 静态资源：网页本身零依赖，直接拷进去即可
COPY web/ /usr/share/nginx/html/

RUN printf 'ok\n' > /usr/share/nginx/html/healthz

EXPOSE 80

HEALTHCHECK --interval=30s --timeout=3s --start-period=5s --retries=3 \
  CMD wget -qO- http://127.0.0.1/healthz >/dev/null 2>&1 || exit 1

CMD ["nginx", "-g", "daemon off;"]
