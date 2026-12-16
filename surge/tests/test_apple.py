"""Local acceptance tests. Do not put private profiles or their contents in test reports."""

import hashlib
import json
import os
import re
import subprocess
import unittest
from pathlib import Path

from surge.apple import render

ROOT = Path(__file__).resolve().parents[1]
CLI = os.environ.get("CLI", "/Applications/Surge.app/Contents/Applications/surge-cli")
NEWS = " 美区新闻"
GATEWAY = " CloudKit 网关"
RELAY = " 专用代理"
AI = " Apple 智能"
SIRI = " Siri 与搜索"
DNS_CASES = (
    "gateway.icloud.com",
    "statici.icloud.com",
    "time.apple.com",
    "cp4.cloudflare.com",
    "apple-relay.cloudflare.com",
    "apple-relay.fastly-edge.com",
    "news-assets.apple.com",
)
ROUTES = {
    "gateway.icloud.com": GATEWAY,
    "setup.icloud.com": "DIRECT",
    "p01-ckdatabase.apple-cloudkit.com": "DIRECT",
    "www.icloud.com.cn": "DIRECT",
    "cvws.icloud-content.com": "DIRECT",
    "p01-content.apzones.com": "DIRECT",
    "statici.icloud.com": "DIRECT",
    "time.apple.com": "DIRECT",
    "probe.icloud.com": "DIRECT",
    "pong.icloud.com": "DIRECT",
    "mask.icloud.com": RELAY,
    "mask-h2.icloud.com": RELAY,
    "mask-api.icloud.com": RELAY,
    "apple-relay.apple.com": AI,
    "apple-relay.cloudflare.com": AI,
    "cp4.cloudflare.com": AI,
    "apple-relay.mask.apple-dns.net": AI,
    "guzzoni.apple.com": SIRI,
    "api.smoot.apple.com": SIRI,
    "news-edge.apple.com": NEWS,
    "news-events.apple.com": NEWS,
    "news-client-search.apple.com": NEWS,
    "news-todayconfig-edge.apple.com": NEWS,
    "news-assets.apple.com": NEWS,
    "news-app-events.apple.com": NEWS,
}


def lines(text: str) -> list[str]:
    return [
        x.strip()
        for x in text.splitlines()
        if x.strip() and not x.lstrip().startswith(("#", ";", "//"))
    ]


def cli(*args: str) -> str:
    return subprocess.check_output([CLI, *args], text=True, stderr=subprocess.DEVNULL)


def profile_pairs() -> list[tuple[Path, Path]]:
    base = Path(os.environ["SURGE_BACKUP"]) / "original"
    cloud = Path(os.environ["SURGE_CLOUD_DIR"])
    local = Path(os.environ["SURGE_LOCAL_DIR"])
    return [
        (base / "iCloud" / name, cloud / name)
        for name in ("SurgePro.conf", "SurgeProMac.conf", "SurgeProTV.conf")
    ] + [(base / "Mac/SurgeProMac.conf", local / "SurgeProMac.conf")]


class SourceTest(unittest.TestCase):
    def test_synthetic_profiles(self) -> None:
        fixture = """[General]
[Proxy Group]
🚀 我的节点 = smart, policy-path=https://example.invalid/nodes
[Rule]
DOMAIN-SUFFIX,push.apple.com,DIRECT
# ======== 2.5 ads
DOMAIN-SET,https://example.invalid/apple_cdn.conf,DIRECT
FINAL,DIRECT
[Host]
[MITM]
hostname = boxjs.com
"""
        for filename in ("SurgePro.conf", "SurgeProMac.conf", "SurgeProTV.conf"):
            result = render(fixture, filename)
            self.assertEqual(render(result, filename), result)
            self.assertLess(
                result.index("DOMAIN,mask.icloud.com,"), result.index("DOMAIN-SUFFIX,icloud.com,")
            )
            self.assertLess(result.index("DOMAIN,guzzoni.apple.com,"), result.index("apple_cdn.conf"))
            self.assertEqual(result.count("DOMAIN,gateway.icloud.com,"), 1)
            with self.assertRaises(ValueError):
                render(result.replace("# <<< Rlues Apple groups", ""), filename)


@unittest.skipUnless(
    all(os.environ.get(k) for k in ("SURGE_BACKUP", "SURGE_CLOUD_DIR", "SURGE_LOCAL_DIR")),
    "本机验收需要指定备份与配置目录",
)
class AppleTest(unittest.TestCase):
    def test_profiles(self) -> None:
        b = Path(os.environ["SURGE_BACKUP"])
        manifest = json.loads((b / "SHA256.json").read_text())
        for name, digest in manifest.items():
            self.assertEqual(hashlib.sha256((b / "original" / name).read_bytes()).hexdigest(), digest)
        for old, new in profile_pairs():
            before, after = old.read_text(), new.read_text()
            self.assertEqual(
                subprocess.run([CLI, "--check", str(new)], capture_output=True, check=False).returncode,
                0,
                new.name,
            )
            self.assertTrue(new.stat().st_mode & 0o077 == 0)
            kept = [
                x
                for x in lines(before)
                if not (
                    "AppleIntelligence.list" in x
                    or "apple_intelligence.conf" in x
                    or "icloud_private_relay.conf" in x
                    or x.startswith(("hostname = weather-", "ca-passphrase =", "ca-p12 ="))
                    or (new.name == "SurgePro.conf" and x.startswith("vif-lockdown"))
                    or (
                        new.name == "SurgeProTV.conf"
                        and x.startswith(("loglevel =", "read-etc-hosts ="))
                    )
                )
            ]
            actual = lines(after)
            self.assertEqual(sum(x not in actual for x in kept), 0, new.name)
            for key in ("ca-passphrase", "ca-p12", "auth-key"):

                def values(text: str, field: str = key) -> list[str]:
                    return [
                        x
                        for x in lines(text)
                        if x.startswith(field + " =") and x.split("=", 1)[1].strip()
                    ]

                self.assertTrue(values(before) == values(after), key)
            self.assertTrue(
                set(re.findall(r"policy-path=([^,\n]+)", before))
                == set(re.findall(r"policy-path=([^,\n]+)", after))
            )
            self.assertTrue(render(before, new.name) == after, new.name)
            self.assertTrue(render(after, new.name) == after, new.name)
            self.assertFalse("weather-analytics-events.apple.com" in after, new.name)
            self.assertEqual("vif-lockdown = true" in actual, new.name == "SurgeProMac.conf")
            print("OK", old.parent.name, new.name, "原有设置与私密字段校验通过")

    def test_routes(self) -> None:
        for _, f in profile_pairs():
            data = f.read_text()
            rules = lines(data.split("[Rule]")[1].split("\n[Host]\n")[0])
            for obsolete in (
                "AppleIntelligence.list",
                "apple_intelligence.conf",
                "icloud_private_relay.conf",
            ):
                self.assertFalse(any(obsolete in x for x in lines(data)), obsolete)
            first_cdn = next(i for i, x in enumerate(rules) if "apple_cdn.conf" in x)
            self.assertEqual(sum("apple_cn.conf" in x for x in rules[:first_cdn]), 1)
            for h, policy in ROUTES.items():
                hits = []
                for x in rules[:first_cdn]:
                    if x.startswith(("DOMAIN,", "DOMAIN-SUFFIX,")):
                        kind, key, dest, *_ = x.split(",")
                        if h == key or (kind == "DOMAIN-SUFFIX" and h.endswith("." + key)):
                            hits.append(dest.strip('"'))
                self.assertEqual(hits[:1], [policy], h)
            for x in lines((ROOT / "rule/Special.list").read_text()):
                self.assertEqual(rules.count(x), 1)
            for group in (RELAY, GATEWAY):
                self.assertTrue(any(x.startswith(group + " = select, DIRECT,") for x in lines(data)))
            if f.name != "SurgeProTV.conf":
                self.assertEqual(
                    sum('external-policy-modifier="block-quic=off"' in x for x in lines(data)), 1
                )
            hosts = lines(data.split("\n[Host]\n")[1].split("[MITM]")[0])
            for h in DNS_CASES:
                self.assertTrue(
                    any(
                        x.startswith(h + " = server:") and "223.5.5.5" in x
                        for x in hosts[
                            : hosts.index(next(i for i in hosts if "/domainset/cdn.conf" in i))
                        ]
                    ),
                    h,
                )
            print(f.name, len(ROUTES), "个域名和 DNS 顺序通过")

    def test_modules(self) -> None:
        b = Path(os.environ["SURGE_BACKUP"]) / "original"
        m = (ROOT / "module/AppleNews.sgmodule").read_text()
        old = (b / "state/news.txt").read_text()
        self.assertEqual(lines(old.split("[Script]")[1]), lines(m.split("[Script]")[1]))
        self.assertIn('DOMAIN,gateway.icloud.com,"' + GATEWAY + '"', m)
        self.assertIn('News.list,"' + NEWS + '"', m)
        self.assertEqual(
            (ROOT / "module/Fries.DNS.sgmodule").read_bytes(),
            (b / "Rlues/surge/module/Fries.DNS.sgmodule").read_bytes(),
        )
        general = (ROOT / "module/Fries.General.sgmodule").read_text()
        for file in ("AppleNews.sgmodule", "Fries.General.sgmodule", "LocationService-Local.sgmodule"):
            for env in ("SURGE_LOCAL_DIR", "SURGE_CLOUD_DIR"):
                self.assertTrue(
                    (ROOT / "module" / file).read_bytes()
                    == (Path(os.environ[env]) / file).read_bytes(),
                    file,
                )
        self.assertIn("hostname = %INSERT%", general)
        self.assertNotIn("hostname-disabled =", general)
        for _, f in profile_pairs():
            hosts = (
                next(x for x in lines(f.read_text()) if x.startswith("hostname ="))
                .split(" = ")[1]
                .split(", ")
            )
            for h in (
                "-*.icloud.com",
                "-apple-relay.apple.com",
                "-cp4.cloudflare.com",
                "-*.apple-cloudkit.com",
            ):
                self.assertIn(h, hosts)
            self.assertNotIn("-*.apple.com", hosts)

    def test_mac(self) -> None:
        self.assertIn("SurgeProMac", cli("profile", "current"))
        effective = cli("dump", "profile", "effective")
        self.assertTrue(
            any(
                "DOMAIN,gateway.icloud.com," in row and GATEWAY in row and "FROM-MODULE:" in row
                for row in lines(effective)
            )
        )
        self.assertEqual(effective.count("📰 News.v1.configs.request ="), 1)
        resources = json.loads(cli("--raw", "external-resource", "list"))["defines"]
        self.assertTrue(all(item["ready"] for item in resources))
        self.assertEqual(
            sum(
                bool(item["local"]) and "定位服务" in (item.get("fromModule") or "")
                for item in resources
            ),
            2,
        )
        pools = json.loads(cli("--raw", "dump", "policy-group-sub-policies"))["map"]
        self.assertTrue(
            any(item["name"].startswith("Relay-") and item["enabled"] for item in pools[RELAY])
        )
        self.assertTrue(all(not item["name"].startswith("Relay-") for item in pools["🚀 我的节点"]))
        for h, dest in {
            **ROUTES,
            "linear.tv.apple.com": "▶ 国外媒体",
            "courier.push.apple.com": "DIRECT",
        }.items():
            m = json.loads(cli("--raw", "rule", "explain", "https://" + h))
            self.assertEqual(m["rule-policy"], dest, h)
            if dest in (GATEWAY, RELAY, "DIRECT"):
                self.assertEqual(m["final-type"], "DIRECT", h)
            if dest == NEWS:
                self.assertTrue(any(step["group"] == "🇺🇸 美国节点" for step in m["steps"]), h)
            print(h, dest, m["final-type"])
        for h in DNS_CASES:
            r = json.loads(cli("--raw", "dns", "lookup", h))
            self.assertTrue(any(k in (r.get("server") or "") for k in ("223.5.5.5", "1.12.12.12")), h)

    def test_compatibility(self) -> None:
        b = Path(os.environ["SURGE_BACKUP"])
        manifest = json.loads((b / "location-SHA256.json").read_text())
        effective = cli("dump", "profile", "effective")
        for k, expected in manifest.items():
            self.assertEqual(
                hashlib.sha256((b / "location-original" / k).read_bytes()).hexdigest(), expected
            )
            if k.endswith(".js"):
                name = "LocationService." + k
                for env in ("SURGE_LOCAL_DIR", "SURGE_CLOUD_DIR"):
                    f = Path(os.environ[env]) / name
                    self.assertTrue(f.exists(), name)
                    self.assertEqual(hashlib.sha256(f.read_bytes()).hexdigest(), expected)
                self.assertEqual(
                    effective.count("script-path=" + name), 1 if k.startswith("request") else 2
                )
        bindings = [
            line
            for line in lines(effective)
            if "📍 LocationService." in line and "script-path=" in line
        ]
        self.assertEqual(len(bindings), 3)
        self.assertTrue(
            all(
                'GeoCountryCode="US"' in line and 'Dispatcher.Hybrid="true"' in line
                for line in bindings
            )
        )
        skip = (
            next(x for x in lines(effective) if x.startswith("skip-proxy = "))
            .split(" = ")[1]
            .split(", ")
        )
        self.assertEqual(len(skip), len(set(skip)))
        self.assertNotIn("192.168.0.0/16", skip)
        self.assertNotIn("192.168.31.0/24", skip)
        self.assertIn("192.168.30.0/24", skip)
        self.assertIn("ff00::/8", skip)
        actual = subprocess.check_output(["scutil", "--proxy"], text=True)
        self.assertTrue(set(skip).issubset(set(re.findall(r"^\s+\d+ : (.+)$", actual, re.MULTILINE))))
        self.assertEqual(
            json.loads(cli("--raw", "proxy-runtime-status", "ts-home"))["tailscale"]["state"], "ready"
        )
        print("代理例外", len(skip), "项全部生效，Tailscale 就绪")
