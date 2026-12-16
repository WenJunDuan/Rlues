# Log — surge-apple-20261216

- 2026-12-16 start: path=Feature item= at=2026-12-16T12:48:29.001Z
- 备份先行。用户私有目录保存 21 项原始文件及状态，另保存定位模块和两个失效远端脚本的本机缓存。没有把设备配置、私有订阅或缓存脚本写入仓库。
- 原件复现 TV 空证书项、News 强制共享网关、旧 AI 列表覆盖。四份原件分别生成和校验，Mac 运行端保留本机进程、证书和交互登录。旧 News 与 General 停用保留。
- 扩展 AC5。重载发现原 LocationService 两个脚本下载均为 404，且 skip-proxy 超限。定位改用原缓存逐字节副本，三份模块及两个脚本安装到 Mac 和配置目录。Mac 系统代理例外 41 项全部生效。独立 Tailscale 占用 UDP 41641，Surge 已用备用端口上线。实际定位接口返回 US，Ponte 局域网通道连接成功。
- 验收环境为 $HOME/Surge-Backups/20261216-204803、$HOME/Library/Mobile Documents/com~apple~CloudDocs/Documents/conf 与 $HOME/Library/Application Support/Surge/Profiles，分别对应 README 三个环境变量。未推送。手机与 TV 实际载入、Apple 账户及业务功能待设备验证。
- 2026-12-16 review c8a3c106: REWORK (1 findings)
- 审查 P1 复现。初版四个中继与新闻资源本地查询命中境外 DNS，新增用例在 cp4.cloudflare.com 转红。生成器改由同一组域名规则展开 Host 映射，覆盖所有 Apple 子组，四个域名已实测改为 223.5.5.5 或 1.12.12.12。补上 Mac News 实际访问的专用事件域名。
- Mac News 当天首页和新闻列表加载成功，定位请求返回 US，CloudKit 系统进程有 15 条直连记录且未标失败。文章正文、推送送达和其他设备业务未用 HTTP 结果代验。独立 Tailscale 程序占据 41641，Surge 内置 Tailscale 回退动态端口后 ready。
- 2026-12-16 review ffe590c2: PASS (0 findings)
- 2026-12-16 shipped (evidence 66f17408e857, review ffe590c2-312b-4d2c-b3e9-7cd8e6cedbb4) at=2026-12-16T13:03:18.173Z
