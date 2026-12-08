# 武汉求职早报

双击 web/index.html 在本机阅读。点击「我的档案」，导入项目目录外的私人 JSON，然后保存。公开网页和本地文件使用不同的浏览器存储，上线后在固定网址再导入一次。分享的链接仅含岗位编号。清除浏览器数据会清除本机档案和记录。

## 发布到 GitHub Pages

在本机可直接双击「发布到GitHub.cmd」。F 盘已备好官方 GitHub CLI。使用其他电脑时，安装 Git 和 [GitHub CLI](https://cli.github.com/)，在此目录右键打开终端，执行 `powershell -ExecutionPolicy Bypass -File .\publish.ps1`。按浏览器提示登录，核对账号后输入 YES。脚本只从本目录发布到当前账号下名为 wuhan-job-morning 的公开仓库。若同名仓库已存在且未关联，会停止以避免覆盖。

部署成功后从 Actions 的 deploy 任务打开网站。公开网址为 https://账号名.github.io/wuhan-job-morning/ 。在正式网址点击「周一 8 点提醒」下载并导入日历，以便提醒带上公网链接。微信内置浏览器若无法导入，可在手机系统浏览器打开。

如果此前导入了每日提醒，请在手机日历中删除旧的整组重复事件，再导入新的每周一提醒。

## 每周更新

每周一北京时间 07:15 触发（UTC 周日 23:15），任务队列可能延迟。Actions 中也可选择「武汉求职早报」→ Run workflow 手动执行。采集成功后保存最近一期数据及更新时间，仅部署 web 目录。全部来源无法核验时任务失败，线上继续提供上一期。公开仓库长期无活动时 GitHub 可能暂停定时工作流，可在 Actions 重新启用。

使用 Node.js 22 或以上运行 `npm ci` 和 `npm run collect` 可本地采集。运行日志会列出来源读取情况。核实首次自动更新时在 Actions 查看触发类型为 schedule 的运行，确认 collect 和 deploy 均成功，并与首页北京时间及来源记录核对。
