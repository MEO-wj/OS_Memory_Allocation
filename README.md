# 连续内存分配与碎片问题验证

操作系统原理课内实践项目 · 第 12 组 · 题目五 · 指导教师：吴俊豪

要回答两个问题：空闲内存总量还够的时候，为什么一次连续申请仍然会失败；最佳适应到底按什么标准挑空闲块，它的"最佳"指什么。

做法是写一个网页模拟器，实现首次适应和最佳适应两种分配策略、释放时的相邻合并，用几组对照实验把"总量够但分不出去"这种现象摆出来，再用手工推演去核对程序。

线上演示：<https://os.demo.unself.cn/>
源码仓库：<https://github.com/MEO-wj/OS_Memory_Allocation>
提交版本与分工：[提交说明](部署网站+源码仓库+分工安排.md)
小组报告：[第12组_题目5_陈子俊-黄应辉-史一飞-梁赫铭-李志恒-蔡旭迪_实践项目.pdf](第12组_题目5_陈子俊-黄应辉-史一飞-梁赫铭-李志恒-蔡旭迪_实践项目.pdf)

## 仓库里有什么

```
.
├── web/                        演示网页，部署时只发布这个目录
│   ├── index.html              页面结构
│   ├── style.css               样式
│   ├── core.js                 状态模型、分配释放、三项检查
│   ├── strategy.js             首次适应、最佳适应
│   ├── cases.js                预置案例
│   └── app.js                  交互、布局渲染、轨迹导出
├── tools/                      实验脚本，只用 Node 标准库
│   ├── gen-traces.js           批量生成轨迹与汇总
│   ├── probe-criterion.js      判据探针，对应 Q1
│   ├── buggy-demo.js           错误版本对照，对应 Q6
│   └── search-counterexample.js 反例搜索，对应 Q3
├── experiments/                实验材料，报告里每个数字的出处
│   ├── inputs/                 6 组操作序列，其中 1 组来自模型推荐
│   ├── traces/                 12 份逐步轨迹、汇总、非法操作与开关对照
│   ├── hand-simulation/        案例 3 的九步手工推演
│   └── hypotheses/             Q1 到 Q6，六个人各一条
├── model-interactions/         4 段关键问答和 1 份合并规则补充材料
├── individual/                 6 份个人分析
├── docker/                     容器部署，可选
├── docs/                       课程任务书
└── .github/workflows/          镜像构建流水线
```

报告 PDF 放在仓库根目录，文件名按课程要求命名。网页和实验脚本都不需要安装依赖，报告已经编译好，看 PDF 不用装 TeX。

## 怎么跑

网页最简单，双击 `web/index.html` 就能用，也可以起个静态服务：

```bash
open web/index.html
```

重新生成实验数据需要 Node：

```bash
node tools/gen-traces.js
node tools/probe-criterion.js
node tools/buggy-demo.js
node tools/search-counterexample.js 20261127 16
```

报告要重新编译的话，需要 XeLaTeX 和 ctex，源文件在提交包里，不在这个仓库。

## 实验怎么做

打开网页，选一个预置案例，或者自己敲操作序列。切换策略，点单步或运行到底。看内存条和四项指标——空闲总量、最大空闲块、空闲块数量、本步结果。

网页上每一步的布局显示在带地址的内存条带中，四项指标同步更新；时间轴上与另一策略结果不同的步骤用琥珀色节点标出，画布右上角也会显示“与 FF/BF 一致或分歧”。想核对报告里的数字，就去 `experiments/traces/` 找对应案例的文件，一行一步。想核对规则理解有没有偏差，就看 `experiments/hand-simulation/` 里的手工推演，案例 3 九步全推了一遍。

输入格式写在 `experiments/inputs/README.md` 里，很简单：`alloc 编号 大小` 和 `free 编号`。

## 部署（可选）

镜像由 GitHub Actions 构建，`docker/Dockerfile` 把 `web/` 和 nginx 配置打进去，推到 GitHub Packages。要更新就打个 tag，然后把 `docker/.env` 里的 `IMAGE_TAG` 改成新标签。

Swarm 或 Arcane 部署用 `docker/compose.yaml`，环境变量在 `docker/.env`，对外端口 10000。单机直接跑也行：

```bash
docker compose -f docker/compose.yaml up -d
```

细节写在 `docker/compose.yaml` 的注释里。

## 分工

陈子俊担任组长，负责内存模型与约定、报告整合，提出的假设是 Q1。

黄应辉负责首次适应实现和两策略失败比对，假设 Q2。

蔡旭迪负责最佳适应实现、同长取低地址规则和反例搜索，假设 Q3。

史一飞负责释放与合并实现、合并开关对照，假设 Q4。

梁赫铭负责演示页面和三组输入的对照，假设 Q5。

李志恒负责三项检查、非法输入测试和错误版本对照，假设 Q6。

每个人的假设在跑程序之前就写好了，登记在 `experiments/hypotheses/` 里，核验结论写在各自的个人分析里。

## 参考

课程任务书见 `docs/任务书.pdf`。基础材料是《Linux 操作系统实验教程》和课程理论教材。模型问答的原始截图在 `model-interactions/`。
