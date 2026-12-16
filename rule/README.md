# Extrm 通用补充规则

Surge、Loon 和 Egern 使用无策略的纯文本列表。每行只有匹配类型和目标，出口由客户端指定。Quantumult X 选右栏的原生分流文件。点击链接可复制订阅地址。

| 通用订阅 | 用途和建议出口 | Quantumult X |
|---|---|---|
| [ExtrmAppleCore.list](https://raw.githubusercontent.com/WenJunDuan/Rlues/main/rule/ExtrmAppleCore.list) | 推送、授权、共享网关，固定直连 | [ExtrmAppleCore.snippet](https://raw.githubusercontent.com/WenJunDuan/Rlues/main/rule/QuantumultX/ExtrmAppleCore.snippet) |
| [ExtrmAppleNews.list](https://raw.githubusercontent.com/WenJunDuan/Rlues/main/rule/ExtrmAppleNews.list) | 美区 News，指定美国组 | [ExtrmAppleNews.snippet](https://raw.githubusercontent.com/WenJunDuan/Rlues/main/rule/QuantumultX/ExtrmAppleNews.snippet) |
| [ExtrmApple.list](https://raw.githubusercontent.com/WenJunDuan/Rlues/main/rule/ExtrmApple.list) | Apple 智能、Siri、专用代理，指定苹果服务组，默认直连 | [ExtrmApple.snippet](https://raw.githubusercontent.com/WenJunDuan/Rlues/main/rule/QuantumultX/ExtrmApple.snippet) |
| [ExtrmDNSDirect.list](https://raw.githubusercontent.com/WenJunDuan/Rlues/main/rule/ExtrmDNSDirect.list) | 国内 DNS，直连 | [ExtrmDNSDirect.snippet](https://raw.githubusercontent.com/WenJunDuan/Rlues/main/rule/QuantumultX/ExtrmDNSDirect.snippet) |
| [ExtrmDNSDirectTV.list](https://raw.githubusercontent.com/WenJunDuan/Rlues/main/rule/ExtrmDNSDirectTV.list) | 电视端国内 DNS，替代上一条 | [ExtrmDNSDirectTV.snippet](https://raw.githubusercontent.com/WenJunDuan/Rlues/main/rule/QuantumultX/ExtrmDNSDirectTV.snippet) |
| [ExtrmDNSProxy.list](https://raw.githubusercontent.com/WenJunDuan/Rlues/main/rule/ExtrmDNSProxy.list) | 境外 DNS，指定代理组 | [ExtrmDNSProxy.snippet](https://raw.githubusercontent.com/WenJunDuan/Rlues/main/rule/QuantumultX/ExtrmDNSProxy.snippet) |
| [ExtrmReject.list](https://raw.githubusercontent.com/WenJunDuan/Rlues/main/rule/ExtrmReject.list) | PCDN 拦截 | [ExtrmReject.snippet](https://raw.githubusercontent.com/WenJunDuan/Rlues/main/rule/QuantumultX/ExtrmReject.snippet) |
| [ExtrmDirect.list](https://raw.githubusercontent.com/WenJunDuan/Rlues/main/rule/ExtrmDirect.list) | 普通 iCloud、账户和静态资源，固定直连 | [ExtrmDirect.snippet](https://raw.githubusercontent.com/WenJunDuan/Rlues/main/rule/QuantumultX/ExtrmDirect.snippet) |

## 顺序与平台差异

- 先匹配 AppleCore、AppleNews、Apple，再匹配普通 iCloud 和通用 CDN。将 ExtrmDirect 放在广告过滤之后，以免放行已拦截的统计域名。原有局域网、进程及私有规则保留在客户端。
- DNSDirect 和 DNSDirectTV 只选一个。DNSProxy 只包含公共 DNS 服务器的 IP。Surge 在 IP 规则集的引用行加 no-resolve。这些规则控制连接出口，不修改 DNS 解析器。
- Loon 的 DOMAIN-WILDCARD 需要 build 1008 或更新版本。Egern 以 rule-set 导入通用列表。
- Quantumult X 的订阅自带 direct、proxy 或 reject。AppleNews 默认使用 proxy，要走美国节点必须用 force-policy 指定已有的美国策略。Apple 默认 direct，如需切换请绑定现有苹果策略组。策略组名按自己的配置替换。

## Surge 引用示例

~~~ini
[Rule]
RULE-SET,https://raw.githubusercontent.com/WenJunDuan/Rlues/main/rule/ExtrmAppleCore.list,DIRECT
RULE-SET,https://raw.githubusercontent.com/WenJunDuan/Rlues/main/rule/ExtrmAppleNews.list,"🇺🇸 美国节点"
RULE-SET,https://raw.githubusercontent.com/WenJunDuan/Rlues/main/rule/ExtrmApple.list," 苹果服务"
RULE-SET,https://raw.githubusercontent.com/WenJunDuan/Rlues/main/rule/ExtrmDNSDirect.list,DIRECT,no-resolve
RULE-SET,https://raw.githubusercontent.com/WenJunDuan/Rlues/main/rule/ExtrmDNSProxy.list,"🚀 我的节点",no-resolve
RULE-SET,https://raw.githubusercontent.com/WenJunDuan/Rlues/main/rule/ExtrmReject.list,REJECT
# 放置广告过滤与本地白名单
RULE-SET,https://raw.githubusercontent.com/WenJunDuan/Rlues/main/rule/ExtrmDirect.list,DIRECT
~~~

## Quantumult X 引用示例

~~~ini
[filter_remote]
https://raw.githubusercontent.com/WenJunDuan/Rlues/main/rule/QuantumultX/ExtrmAppleCore.snippet, tag=ExtrmAppleCore, enabled=true
https://raw.githubusercontent.com/WenJunDuan/Rlues/main/rule/QuantumultX/ExtrmAppleNews.snippet, tag=ExtrmAppleNews, force-policy=美国节点, enabled=true
https://raw.githubusercontent.com/WenJunDuan/Rlues/main/rule/QuantumultX/ExtrmApple.snippet, tag=ExtrmApple, force-policy=苹果服务, enabled=true
https://raw.githubusercontent.com/WenJunDuan/Rlues/main/rule/QuantumultX/ExtrmDNSDirect.snippet, tag=ExtrmDNSDirect, enabled=true
https://raw.githubusercontent.com/WenJunDuan/Rlues/main/rule/QuantumultX/ExtrmDNSProxy.snippet, tag=ExtrmDNSProxy, enabled=true
https://raw.githubusercontent.com/WenJunDuan/Rlues/main/rule/QuantumultX/ExtrmReject.snippet, tag=ExtrmReject, enabled=true
https://raw.githubusercontent.com/WenJunDuan/Rlues/main/rule/QuantumultX/ExtrmDirect.snippet, tag=ExtrmDirect, enabled=true
~~~
