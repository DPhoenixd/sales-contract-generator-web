# 销售合同生成工具 Web 版

这是桌面版 `销售合同生成工具` 的网页版第一版。前端使用 React + Vite，后端使用 Python 标准库 HTTP Server，不新增 Python Web 框架依赖。

## 运行

1. 启动后端 API：

```powershell
cd "D:\codex application\sales-contract-web"
& "C:\Users\Administrator.DESKTOP-IHU3GVM\.cache\codex-runtimes\codex-primary-runtime\dependencies\python\python.exe" -X utf8 backend\server.py
```

2. 启动前端：

```powershell
cd "D:\codex application\sales-contract-web"
cmd /c npm run dev
```

3. 浏览器打开：

```text
http://127.0.0.1:5173
```

## 设计说明

- 后端默认复用桌面工具目录：`D:\codex application\合同自动生成工具`
- 订单文字解析、客户资料解析、Excel 合同生成继续调用桌面版 `contract_tool.py` 的核心函数。
- 前端只负责更现代、更清晰的销售录入流程。

## GitHub Pages

GitHub Pages 只托管前端页面。完整功能仍需要在使用者电脑上运行本地 Python API：

```powershell
cd "D:\codex application\sales-contract-web"
& "C:\Users\Administrator.DESKTOP-IHU3GVM\.cache\codex-runtimes\codex-primary-runtime\dependencies\python\python.exe" -X utf8 backend\server.py
```

前端默认连接：

```text
http://127.0.0.1:8787
```
