# U01 正式整链关闭范围决策（主控）

日期：2026-12-19

## 1. 决定

依据独立预审 `docs/acceptance/2026-12-19-U01-formal-closure-preaudit.md`，主控接受以下等价证据边界，用于 U01 正式整链关闭复核；不新增业务功能或测试，沿用 round-117 完整 890 项。若独立正式关闭复核认为边界不足，则 U01 继续保持 partial。

## 2. 接受的范围边界

1. **U01-S01—S03**：真实 SKU/计划/内容项/取消创建由 `acceptance-af.spec.ts` 承载；跨商品 SKU、旧版本、无权商品/数量等失败分支由后端 `test_catalog.py`、`test_content_plans.py` 等承载。不宣称 U01 同链真实页面逐项覆盖。
2. **U01-S07**：候选报价比较、有效期/过期、旧版本/超量分配/遗漏选项、并发确认由 `package-g.spec.ts`、`u02-creator-operation.spec.ts`、`test_cooperations_concurrency.py` 等承载；U01 同链只覆盖基础确认与同 payload 重放。
3. **U01-S08**：全终止零交付、终止后归档只读/再采购由 `test_package_e_termination.py`、`test_package_f_termination_capacity.py`、`package-e.spec.ts` 等承载；U01 同链覆盖终止释放与计划容量回算。
4. **线下报价**：由品牌内部提案真实页面 `brand.spec.ts:527` 等覆盖，属内部模块，不宣称在 U01 公开需求/咨询链内。
5. **角色生命周期**：接受阶段一 4 项与阶段二 5 项作为全局角色证据；U02 权限测试不是 U01 专属页面证据，不上调角色计数。

## 3. 进入正式关闭复核的前置条件

- 使用 round-117 完整 890 项（886 通过、0 失败、4 跳过，23.6 分钟）；不新增测试/代码；
- U01 架构旅程与开发顺序同步，A 门禁按当前源码/架构文档重签；
- 独立正式关闭复核 `docs/acceptance/2026-12-19-U01-formal-closure-review.md` 通过。

## 4. 不可宣称

- 不提前宣称 U01 已正式关闭；不把模块/后端证据写成 U01 同链真实页面逐项覆盖；不上调角色计数；不表示 U01—U06 或九角色完成。
