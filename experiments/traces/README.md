# 程序原始输出

这里放程序跑出来的东西，是报告里每个数字的出处。全部由脚本生成，不需要手动改。

## 怎么来的

跑 `node tools/gen-traces.js` 会一次性生成所有案例的轨迹和汇总。另外三个脚本各自管一件事：`probe-criterion.js` 出判据探针，`buggy-demo.js` 出错误版本对照，`search-counterexample.js` 出反例搜索的记录。

## 逐步轨迹

每个案例两种策略各一份 JSONL，一行一步，比如 `case3-fragmentation-ff.jsonl` 和 `case3-fragmentation-bf.jsonl`。每行记了这一步做了什么、选中哪块、操作之后的完整布局（带地址）、四项指标、三项检查结果，还有 `diff` 字段标记这一步两种策略是不是不一样。文件最后一行是汇总，记了失败次数、失败步和期末检查。

案例 4 的文件名是 `case4-q3-counterexample-*.jsonl`，因为它是验证 Q3 那条假设用的。

## 汇总和对照

`summary.json` 是五个案例的总账：各策略失败几次、错在哪几步、差异步是哪几步、最后的检查过没过。

`illegal-ops.json` 记的是七种非法操作的测试结果，都是报错加状态不变。

`merge-onoff.json` 是合并开关的对照，同一个案例 3，第 9 步开合并是 1 块、关合并是 4 块。

`buggy-version.txt` 是那个故意写错的版本跑出来的过程，第 6 步之后守恒检查开始报错。

`criterion-probes.json` 是五组判据探针，用来验证"成败只看最大空闲块"（对应 Q1）。

`case4-q3-counterexample.txt` 是反例搜索的记录，包含两策略逐步对照和最后的失败次数。

## 一句话

报告里写"见某文件第几步"，就是让人到这里来查。所以这些文件别手改，要改就改脚本重新生成。
