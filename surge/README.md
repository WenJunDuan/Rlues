# SurgePro 的 Apple 分流

三端配置由 `apple.py` 从本目录的 `rule/` 和每台设备的原配置生成。生成的规则内联到配置，更新这里的列表后应重新生成，不依赖仓库发布。

## 文件位置

- `conf/` 存放从 iCloud 配置目录原样复制的 SurgePro.conf、SurgeProMac.conf 和 SurgeProTV.conf。副本只保存在本机，由 Git 忽略，和原件不会自动同步。Mac 正在运行的配置包含本机身份，仍保存在 Surge 的 Profiles 目录。
- `module/` 集中维护三个本地模块及两个定位脚本。Mac 的 Profiles 目录通过符号链接加载这五个文件，移动仓库时需相应更新链接。定位脚本只保存在本机，由 Git 忽略。
- `rule/` 存放规则源。Surge 的内置模块和通过订阅安装的模块仍由客户端管理。

## 使用

- ` 美区新闻` 默认使用美国组。首次加载、重置或出现内容不全时，可把 ` CloudKit 网关` 临时切到美国，加载后切回 DIRECT。该网关也承载其他系统流量。
- ` 专用代理` 默认 DIRECT。iOS 和 Mac 另提供单独导入的 Relay- 节点，仅这些副本使用 `block-quic=off`。实际中继仍要求节点支持 UDP 和服务所在地区可用。TV 保留原来的 QUIC 兼容设置。
- ` Apple 智能` 默认跟随原人工智能组，TV 默认跟随美国组。` Siri 与搜索` 跟随 Apple 智能，可改 DIRECT。TV 的 Siri 默认直连。
- 普通 iCloud、账户和推送直连。保留通用苹果组、影音组和广告过滤。主配置例外在设备原有的 Mac 进程规则之后。

Mac 的 Surge 使用 UDP 41642，给独立 Tailscale 客户端留出 41641。生成器只迁移 Mac 的 Home 段中原有的 41641。iOS 端口和其他自选端口保持原值。如果路由器专门为 Surge 配置了 UDP 端口转发，目标端口需与 Mac 的 Surge 一致。

## 模块

安装前保留原模块。每一对只启用一个版本，分别在设备上操作。Mac 和 iOS 使用同一份功能定义，各自维护策略选择。TV 无需安装这些模块即可使用内联分流。

| 新模块 | 停用的旧版 | 用途 |
|---|---|---|
| AppleNews.sgmodule | iRingo News | 保留 3.2.1 的三个脚本，新闻与网关分别使用主配置里的两个策略组 |
| Fries.General.sgmodule | Fries General（定制） | 精简系统代理例外，提前排除敏感的解密主机 |
| LocationService-Local.sgmodule | iRingo LocationService | 沿用原 1.0.1 的定位与调度规则，避免已失效的远端脚本链接 |

在 iOS 上首次安装时，从本机 `module/` 传入表中三个模块，并将 `LocationService.request.bundle.js` 和 `LocationService.response.bundle.js` 放在**使用中的配置文件同一目录**。文件不齐时保留可用的旧版与缓存。保留 Fries DNS、天气、TV 和其他现用模块。News 和定位要沿用设备原有的重写、脚本和受信任证书设置。

## 重新生成和检查

通过 `python3 surge/apple.py <原配置绝对路径> <仓库外的新文件路径>` 生成副本。输入文件名限 SurgePro.conf、SurgeProMac.conf 和 SurgeProTV.conf。命令不覆盖已有文件，也不重载客户端。分流规则在成对的 Rlues Apple 标记内生成，设备差异保持在标记外。模板中的 Tailscale 占位符要使用设备自身的认证信息替代，不能用模板覆盖已登录的本机配置。

从仓库根目录运行 `python3 -m unittest discover -s surge/tests -v` 做离线回归。完整验收需将环境变量 SURGE_CLOUD_DIR 和 SURGE_LOCAL_DIR 分别指向三端配置目录和 Mac 运行目录，并在 Mac 加载配置后运行同一检查。完整验收也会比对本机 `conf/` 与 iCloud 原件，若原件后来改过，需先核对两处的差异。测试直接读取现用文件和 Surge CLI 的运行状态，校验规则、模块、脚本摘要、DNS、系统代理例外和 Tailscale 双栈端口，无需历史副本。本机检查以当前设备的登录方式、默认选路和上述端口为准。
