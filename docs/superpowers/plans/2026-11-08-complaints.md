# Complaints Implementation Plan

Goal: 完成原P包公开内容投诉受理闭环。Spec: ../specs/2026-11-08-complaints-design.md。
Architecture: 模块化单体，Actor本人范围与PlatformActor处理范围分离；公开快照证据与现有治理独立。沿用当前PG、FastAPI和Next.js，不增加依赖、公共grant或微服务。

- [x] 确认原规划范围与固定接口、状态、权限。
- [x] Backend: 新迁移/模型/API、定点真实PG测试，旧迁移守恒。
- [x] UI: 举报组件及本人/平台投诉页，定点组件/HTTP测试。
- [x] Parent: 路由、入口、类型、备份迁移，真实双端投诉流程。
- [x] 一次有限审查、定点修复、最终验证及单一功能说明/进度同步。

交付证据见verification：父级45专项+4新增/邻域+1head PG通过，32Node、10浏览器、构建与类型通过。限定审查无剩余确认发现。首次公共管理员授权仍待确认；本包不代表原P全部完成。

Windows用PS7，真实PG隔离schema；不改Git/Linear/学校文档。服务使用9001/9002，保留原数据。实施按TDD，按风险决定验证量，不重跑无关全系统套件。
