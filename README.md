# 连续内存分配与碎片问题验证

操作系统原理课内实践项目 · **第 12 组** · **题目五** · 指导教师：吴俊豪

> 研究问题：空闲内存总量足够时，为什么一次**连续**内存申请仍可能失败？
> 最佳适应（Best Fit）依据什么标准作选择？它"最佳"在哪里，又差在哪里？

本项目通过一个可交互的网页模拟器，实现**首次适应（First Fit）**与**最佳适应（Best Fit）**
两种连续内存分配策略，以及释放时的**相邻空闲区合并**，用三组对照实验展示
**外部碎片**导致"总量够、连续块不够"的申请失败现象，并完成人工推演核对。

---

## 一、仓库结构

```
.
├── README.md                        ← 本文件
├── SUBMISSION.md                    ← 提交清单（对照任务书逐项打勾）
├── docs/                            ← 课程原始材料
│   ├── 任务书.pdf                          # 课程任务书（16 页）
│   └── 任务书-文本版.txt                   # 纯文本版，便于检索
├── web/                             ← 演示网页（Cloudflare Pages 部署根目录）
│   ├── index.html                   # 页面结构
│   ├── style.css                    # 样式
│   ├── core.js                      # 状态、分配/释放、三项检查（浏览器/Node 通用）
│   ├── strategy.js                  # 首次适应、最佳适应
│   ├── cases.js                     # 预置案例
│   └── app.js                       # 交互、布局渲染、轨迹导出
├── tools/                           ← 实验脚本（Node，无第三方依赖）
│   ├── gen-traces.js                # 批量生成轨迹与汇总
│   ├── probe-criterion.js           # 判据探针（假设 Q1）
│   ├── buggy-demo.js                # 错误版本对照（假设 Q6）
│   └── search-counterexample.js     # 反例搜索（假设 Q3，固定种子）
├── experiments/
│   ├── inputs/                      ← 5 组操作序列（4 组设计 + 1 组反例）
│   ├── traces/                      ← 程序原始输出（逐步轨迹、汇总、检查记录）
│   ├── hand-simulation/             ← 人工推演表（手算 vs 程序逐项核对）
│   └── hypotheses/                  ← 六份假设登记表（含核验结论）
├── model-interactions/              ← 大模型关键交互记录（4 段，待填真实问答）
├── individual/                      ← 每人个人分析（6 份骨架）
└── report/                          ← 报告模板（XeLaTeX）
    ├── main.tex
    ├── main.pdf
    ├── Makefile
    └── assets/logo.png
docker/                            ← 容器与部署
    ├── Dockerfile                        # 演示镜像（nginx + web/）
    ├── nginx.conf                        # nginx 站点配置
    ├── compose.yaml                      # Stack 定义（Arcane 直接认这个文件名）
    ├── .env                              # IMAGE_TAG 与 PORT
    └── Dockerfile.report                 # 编译报告的镜像（可选）
```

## 二、快速开始

```bash
# 演示网页：无第三方依赖，直接用浏览器打开
open web/index.html          # macOS（或双击文件）

# 重新生成全部实验数据（需要 Node.js）
node tools/gen-traces.js
node tools/probe-criterion.js
node tools/buggy-demo.js
node tools/search-counterexample.js 20261127 16

# 编译报告（需要 XeLaTeX）
cd report && make
```

**在线演示**：部署到 Cloudflare Pages 后填写
`https://<你的项目>.pages.dev`（构建目录填 `web`，纯静态无后端）

### 部署演示网页

镜像由 GitHub Actions 构建：`.github/workflows/docker.yml` 用 `docker/Dockerfile`，
把 `web/` 和 `docker/nginx.conf` 打进镜像，推到 GitHub Packages（GHCR）。

1. 触发构建：`git tag v1.0.0 && git push origin v1.0.0`，或在 Actions 页面点 Run workflow；
2. 产物在仓库的 **Packages** 页，建议设为 Public（包详情 → Package settings → Change visibility），
   这样服务器拉取不用凭证；
3. 部署：把 `docker/compose.yaml` 贴进 Arcane 的 Stack（文件名就叫 compose.yaml），或
   `docker stack deploy --with-registry-auth -c docker/compose.yaml memalloc`；
4. 访问 `http://<节点IP>:10000`（端口在 `docker/.env` 里改 `PORT`）。

单机想直接跑：`docker compose -f docker/compose.yaml up -d`。

更新版本 = 打新 tag，再把 `docker/.env` 的 `IMAGE_TAG` 改成新标签即可，`compose.yaml` 不用动。

### 用 Docker 编译报告 / 跑脚本

这两步平时用不到，换台没有 TeX 或 Node 的机器时才需要：

```bash
# 编译报告：容器里跑 make，PDF 落回本地 report/
docker build -f docker/Dockerfile.report -t memalloc-report .
docker run --rm -v "$PWD/report:/work/report" -w /work/report memalloc-report

# 重新生成实验轨迹（需要 node 时）
docker run --rm -v "$PWD:/work" -w /work node:22-alpine node tools/gen-traces.js
```

注意：在 Linux 上跑 `report` 容器时，`make` 生成的文件属主是 root，编译完可以
`sudo chown -R $USER report` 改回来。macOS 的 Docker Desktop 默认会做映射，一般不用管。

## 三、实验复现步骤

1. 打开演示网页，选择预置案例（或输入自定义操作序列）；
2. 切换策略（首次适应 / 最佳适应），点击"运行"或"单步"；
3. 对照 `experiments/traces/` 中的原始输出核对逐步布局与指标；
4. 用 `experiments/hand-simulation/` 的人工推演表核对至少一组序列；
5. 输入格式约定见 `experiments/inputs/README.md`。

## 四、提交材料清单（逐项对照见 `SUBMISSION.md`）

- [ ] 基本信息表：题号、组号、成员分工、演示网址、仓库网址 + 完整 commit SHA
- [ ] 源码压缩包（与提交版本一致）+ 依赖说明 + 本地启动/部署步骤
- [ ] 小组报告 4~6 页（问题与假设 → 方法 → 关键实验 → 模型核验 → 结论与局限）
- [ ] 实验材料：三组双策略对照、碎片失败状态图、三种合并记录、人工推演、约束/非法输入检查
- [ ] 大模型交互记录 3~5 段（`model-interactions/`）
- [ ] 每人个人分析（放 `individual/`，模板见 report/）
- [ ] 打包命名：`组号_题目五_姓名1-姓名2-姓名3-姓名4-姓名5_实践项目.zip`

## 报告模板（LaTeX）

小组报告用 `report/` 下的 LaTeX 模板（个人分析不提供 LaTeX 模板，直接写在 `individual/` 目录的 Markdown 中），版式基线取自学校论文模板库
`Paper_Library/计算方法实验报告模板`（XeLaTeX + ctex）。

章节骨架与评分维度对应：摘要 → 模型构建（假设与约束）→ 算法实现 → 实验设计 →
结果与分析 → 结论与局限 → 附录（程序代码 / 小组分工 / AI 工具使用说明）。

```bash
cd report
make                    # xelatex 跑两遍，生成 main.pdf（等同于 xelatex main）
make clean              # 清理 aux/log
```

报告中的内存布局图由 TikZ 命令 `\membar` 直接绘制（不必截图），用法见模板注释。

## 五、分工（六人）

| 成员 | 学号 | 假设 | 主要职责 | 个人成果与证据 |
|------|------|------|----------|----------------|
| 陈子俊（组长） | 2024612033 | Q1 | 内存模型与约束定义、报告整合 | 模型约定、守恒与重叠检查 |
| 黄应辉 | 2024611031 | Q2 | 首次适应实现 | 地址顺序查找、失败处理、双策略失败比对 |
| 蔡旭迪 | 2024612028 | Q3 | 最佳适应实现 | 候选区选择、同长取低地址、反例搜索 |
| 史一飞 | 2024612031 | Q4 | 释放与合并测试 | 三种合并案例、合并开/关对照 |
| 梁赫铭 | 2024612036 | Q5 | 演示页面与比较分析 | 布局与指标页面、三组输入、分歧步对照 |
| 李志恒 | 2024612066 | Q6 | 约束检查与反例实验 | 三项自动检查、非法输入测试、故障版本对照 |

每人的假设须在程序运行前提出并登记（`experiments/hypotheses/`），核验结论写入各自的
`individual/` 个人分析；`experiments/hypotheses/` 为假设登记表。

## 六、参考来源

- 课程任务书：《操作系统原理课内实践项目任务书》（见 `docs/任务书.pdf`）
- 基础材料：《Linux 操作系统实验教程》及课程理论教材
- 大模型交互记录：`model-interactions/`
