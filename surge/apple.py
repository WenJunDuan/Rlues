"""Render shared Apple rules into a new, private SurgePro profile. Never reload Surge here."""

import argparse
import os
import re
from pathlib import Path

ROOT = Path(__file__).resolve().parent
AI = " Apple 智能"
SIRI = " Siri 与搜索"
RELAY = " 专用代理"
NEWS = " 美区新闻"
GATEWAY = " CloudKit 网关"
US = "🇺🇸 美国节点"
CN_RULE = 'RULE-SET,https://ruleset.skk.moe/List/non_ip/apple_cn.conf,"🌐 全球直连"'
GATEWAY_HOST = "gateway.icloud.com"


def source(name: str) -> list[str]:
    data = (ROOT / "rule" / (name + ".list")).read_text(encoding="utf-8")
    return [x.strip() for x in data.splitlines() if x.strip() and not x.lstrip().startswith("#")]


def groups(text: str, tv: bool) -> list[str]:
    ai = [US, "✺ 人工智能"] if tv else ["✺ 人工智能", US]
    siri = ["DIRECT", AI] if tv else [AI, "DIRECT"]

    def select(label: str, members: list[str]) -> str:
        options = [m if m == "DIRECT" else f'"{m}"' for m in members]
        return f"{label} = select, " + ", ".join(options) + ", category=Apple"

    result = [
        select(AI, [*ai, "DIRECT"]),
        select(SIRI, siri),
        select(NEWS, [US, "DIRECT"]),
        select(GATEWAY, ["DIRECT", US]),
    ]
    if tv:
        result.append(select(RELAY, ["DIRECT", US]))
    else:
        # external-policy-modifier only operates on policy-path imports. Keep the original pool intact.
        paths = re.findall(r"^🚀 我的节点 = .*?policy-path=([^,\n]+)", text, re.MULTILINE)
        if len(paths) != 1:
            raise ValueError("主节点订阅缺失或不唯一")
        result.append(
            f"{RELAY} = select, DIRECT, policy-path={paths[0]}, update-interval=86400, "
            "policy-regex-filter=(?i)^(?!.*(弃用|到期|剩余|Traffic|Expire)).*US-Frontier, "
            'external-policy-name-prefix=Relay-, external-policy-modifier="block-quic=off", category=Apple'
        )
    return result


def rules() -> list[str]:
    out = [f'DOMAIN,{GATEWAY_HOST},"{GATEWAY}"']
    for name, group in [
        ("AppleNews", NEWS),
        ("AppleIntelligence", AI),
        ("AppleSiri", SIRI),
        ("ApplePrivateRelay", RELAY),
    ]:
        out += [f'{entry},"{group}"' for entry in source(name)]
    out += [
        "DOMAIN,probe.icloud.com,DIRECT",
        "DOMAIN,pong.icloud.com,DIRECT",
        "DOMAIN,statici.icloud.com,DIRECT",
    ]
    return out


def patterns(*names: str) -> list[str]:
    hosts = []
    for name in names:
        for line in source(name):
            kind, host = line.split(",")
            hosts.append(host)
            if kind == "DOMAIN-SUFFIX":
                hosts.append("*." + host)
    return hosts


def exclusions() -> str:
    hosts = [
        "icloud.com",
        "*.icloud.com",
        "icloud.com.cn",
        "*.icloud.com.cn",
        "*.icloud-content.com",
        "*.apple-cloudkit.com",
        "*.apzones.com",
        "idmsa.apple.com",
        "gsa.apple.com",
        "account.apple.com",
        "appleid.apple.com",
    ]
    hosts.extend(patterns("AppleIntelligence", "AppleSiri", "ApplePrivateRelay"))
    return ", ".join("-" + h for h in hosts)


def dns() -> list[str]:
    # Keep local lookups independent of remote CDN/AI rules even when switching to DIRECT.
    hosts = [GATEWAY_HOST, "statici.icloud.com"]
    hosts.extend(
        patterns("AppleNews", "AppleIntelligence", "AppleSiri", "ApplePrivateRelay", "AppleDirect")
    )
    return [h + " = server:https://223.5.5.5/dns-query,https://1.12.12.12/dns-query" for h in hosts]


def render(text: str, device: str) -> str:
    tv = device == "SurgeProTV.conf"
    if device not in {"SurgePro.conf", "SurgeProMac.conf", "SurgeProTV.conf"}:
        raise ValueError("未识别的配置文件名")
    for section in ("General", "Proxy Group", "Rule", "Host", "MITM"):
        if text.splitlines().count(f"[{section}]") != 1:
            raise ValueError(f"缺少或重复的配置段 {section}")
    # Strip the previous generated blocks. Leave device-specific lines byte-for-byte intact.
    text = re.sub(r"(?ms)^# >>> Rlues Apple (\w+)\n.*?^# <<< Rlues Apple \1\n", "", text)
    if (
        "# >>> Rlues Apple" in text
        or "# <<< Rlues Apple" in text
        or any(
            line.startswith(f"{name} = ")
            for line in text.splitlines()
            for name in (AI, SIRI, RELAY, NEWS, GATEWAY)
        )
    ):
        raise ValueError("Apple 标记不完整或策略重名，请检查来源配置")
    inserts = {
        "[Proxy Group]": ("groups", groups(text, tv)),
        "DOMAIN-SUFFIX,push.apple.com,DIRECT": ("priority", rules()),
        "[Host]": ("dns", dns()),
    }
    out = []

    def block(label: str, content: list[str]) -> None:
        out.extend([f"# >>> Rlues Apple {label}", *content, f"# <<< Rlues Apple {label}"])

    section = ""
    for line in text.splitlines():
        if line.startswith("["):
            section = line.strip()
        # The standalone Tailscale client already owns UDP 41641 on this Mac.
        if (
            device == "SurgeProMac.conf"
            and section == "[Tailscale Home]"
            and line == "listen-port = 41641"
        ):
            line = "listen-port = 41642"
        if line == CN_RULE or any(
            k in line
            for k in (
                "/AppleIntelligence.list",
                "/apple_intelligence.conf",
                "/icloud_private_relay.conf",
            )
        ):
            continue
        if device == "SurgePro.conf" and line.startswith("vif-lockdown ="):
            continue
        if tv and line.startswith(("read-etc-hosts =", "loglevel =")):
            continue
        if tv and re.fullmatch(r"ca-(passphrase|p12)\s*=\s*", line):
            continue
        if line.startswith("# ") and "AppleIntelligence.list" in line:
            line = (
                "# Apple 分流来自 Rlues/surge 本地规则"
                if "claude.list" not in line
                else "# ======== 6 人工智能 ========"
            )
        if line.startswith("# ") and device == "SurgeProMac.conf":
            line = line.replace(
                "预留 6.11+ MCP Server 与 6.13+ vif-lockdown", "启用 6.13+ vif-lockdown"
            )
            line = line.replace(
                "预留 listen-port / allow-peer-access", "启用 listen-port / allow-peer-access"
            )
        if line.startswith("# ") and "适配 Surge" in line:
            line = line.replace("2026-12-09", "2026-12-16")
        if line.startswith("hostname = ") and "boxjs.com" in line:
            keep = [
                h.strip()
                for h in line.split("=", 1)[1].split(",")
                if h.strip() != "weather-analytics-events.apple.com"
                and h.strip() not in exclusions().split(", ")
            ]
            line = "hostname = " + ", ".join([exclusions(), *keep])
        if line.startswith("# ======== 2.5 "):
            block("pcdn", source("Special"))
        if line.startswith("DOMAIN-SET,") and "/apple_cdn.conf," in line:
            # Broad suffixes after ad blocking, narrow exceptions above.
            block("direct", [entry + ",DIRECT" for entry in source("AppleDirect")] + [CN_RULE])
        out.append(line)
        if line in inserts:
            block(*inserts[line])
    for label in ("groups", "priority", "pcdn", "direct", "dns"):
        if out.count(f"# >>> Rlues Apple {label}") != 1:
            raise ValueError(f"无法唯一定位 {label}")
    if not any(x.startswith("hostname = -icloud.com,") for x in out):
        raise ValueError("MITM 主机列表未更新")
    return "\n".join(out) + "\n"


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("profile", type=Path)
    parser.add_argument("destination", type=Path, help="A new file outside the repository")
    args = parser.parse_args()
    if args.destination.resolve().is_relative_to(ROOT.parent):
        parser.error("含私密字段的配置不能写入仓库")
    content = render(args.profile.read_text(encoding="utf-8"), args.profile.name)
    fd = os.open(args.destination, os.O_WRONLY | os.O_CREAT | os.O_EXCL, 0o600)
    with os.fdopen(fd, "w", encoding="utf-8") as fp:
        fp.write(content)
