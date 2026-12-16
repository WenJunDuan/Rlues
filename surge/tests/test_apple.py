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
    "news-sports-events.apple.com": NEWS,
    "news-client.apple.com": NEWS,
}


def lines(text: str) -> list[str]:
    return [
        x.strip()
        for x in text.splitlines()
        if x.strip() and not x.lstrip().startswith(("#", ";", "//"))
    ]


def cli(*args: str) -> str:
    return subprocess.check_output([CLI, *args], text=True, stderr=subprocess.DEVNULL)


def profiles() -> list[Path]:
    cloud = Path(os.environ["SURGE_CLOUD_DIR"])
    local = Path(os.environ["SURGE_LOCAL_DIR"])
    return [cloud / name for name in ("SurgePro.conf", "SurgeProMac.conf", "SurgeProTV.conf")] + [
        local / "SurgeProMac.conf"
    ]


class SourceTest(unittest.TestCase):
    def test_synthetic_profiles(self) -> None:
        fixture = """[General]
[Tailscale Home]
auth-key = example-only
[Proxy Group]
🚀 我的节点 = smart, policy-path=https://example.invalid/nodes
[Rule]
PROCESS-NAME,example,DIRECT
DOMAIN,example.invalid,"▶ 国外媒体"
DOMAIN-SUFFIX,push.apple.com,DIRECT
# ======== 2.5 ads
DOMAIN-SET,https://example.invalid/apple_cdn.conf,DIRECT
FINAL,DIRECT
[Host]
[MITM]
hostname = boxjs.com
ca-passphrase = example-only
ca-p12 = example-only
"""
        protected = [x for x in lines(fixture) if "example" in x]
        for filename in ("SurgePro.conf", "SurgeProMac.conf", "SurgeProTV.conf"):
            result = render(fixture, filename)
            self.assertEqual(render(result, filename), result)
            for row in protected:
                self.assertEqual(lines(result).count(row), 1)
            self.assertEqual(
                set(re.findall(r"policy-path=([^,\n]+)", result)), {"https://example.invalid/nodes"}
            )
            self.assertLess(
                result.index("DOMAIN,mask.icloud.com,"), result.index("DOMAIN-SUFFIX,icloud.com,")
            )
            self.assertLess(result.index("DOMAIN,guzzoni.apple.com,"), result.index("apple_cdn.conf"))
            self.assertEqual(result.count("DOMAIN,gateway.icloud.com,"), 1)
            with self.assertRaises(ValueError):
                render(result.replace("# <<< Rlues Apple groups", ""), filename)


@unittest.skipUnless(
    all(os.environ.get(k) for k in ("SURGE_CLOUD_DIR", "SURGE_LOCAL_DIR")),
    "本机验收需要指定 iCloud 与 Mac 配置目录",
)
class AppleTest(unittest.TestCase):
    def test_profiles(self) -> None:
        for new in profiles():
            if new.parent == Path(os.environ["SURGE_CLOUD_DIR"]):
                copy = ROOT / "conf" / new.name
                self.assertFalse(copy.is_symlink() or new.samefile(copy), new.name)
                self.assertFalse(copy.stat().st_mode & 0o077, new.name)
                self.assertTrue(copy.read_bytes() == new.read_bytes(), new.name)
                subprocess.run(["git", "check-ignore", "-q", str(copy)], cwd=ROOT, check=True)
            after = new.read_text()
            self.assertEqual(
                subprocess.run([CLI, "--check", str(new)], capture_output=True, check=False).returncode,
                0,
                new.name,
            )
            self.assertFalse(new.is_symlink() or new.stat().st_mode & 0o077, new.name)
            actual = lines(after)
            paths = re.findall(r"policy-path=([^,\n]+)", after)
            self.assertEqual(len(set(paths)), 1, new.name)
            self.assertEqual(len(paths), 1 if new.name == "SurgeProTV.conf" else 2, new.name)
            if new.parent == Path(os.environ["SURGE_LOCAL_DIR"]):
                for field in ("ca-p12", "ca-passphrase"):
                    self.assertTrue(any(re.match(rf"^{field} = \S", x) for x in actual), field)
                self.assertTrue("interactive-login = true" in actual)
            elif new.name != "SurgeProTV.conf":
                self.assertTrue(any(x.startswith("auth-key = ") for x in actual))
            self.assertTrue(any("▶ 国外媒体" in x for x in actual))
            if new.name == "SurgeProMac.conf":
                self.assertTrue(any(x.startswith("PROCESS-NAME,") for x in actual))
            self.assertTrue(render(after, new.name) == after, new.name)
            self.assertFalse("weather-analytics-events.apple.com" in after, new.name)
            self.assertEqual("vif-lockdown = true" in actual, new.name == "SurgeProMac.conf")
            print("OK", new.parent.name, new.name, "语法与设备设置通过")

    def test_routes(self) -> None:
        for f in profiles():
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
        m = (ROOT / "module/AppleNews.sgmodule").read_text()
        self.assertIn('CountryCode:"US"', m)
        self.assertIn('DOMAIN,gateway.icloud.com,"' + GATEWAY + '"', m)
        self.assertIn('News.list,"' + NEWS + '"', m)
        current_dns = cli("module", "show", "🍟 Fries: 🌐 DNS (定制)")
        dns = (ROOT / "module/Fries.DNS.sgmodule").read_text()
        self.assertTrue(lines(current_dns[current_dns.index("#!name") :]) == lines(dns), "Fries DNS")
        general = (ROOT / "module/Fries.General.sgmodule").read_text()
        for file in ("AppleNews.sgmodule", "Fries.General.sgmodule", "LocationService-Local.sgmodule"):
            source = ROOT / "module" / file
            self.assertFalse(source.is_symlink(), file)
            self.assertTrue(source.samefile(Path(os.environ["SURGE_LOCAL_DIR"]) / file), file)
        self.assertIn("hostname = %INSERT%", general)
        self.assertNotIn("hostname-disabled =", general)
        for f in profiles():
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
        for name in ("v1.configs", "analyticseventsv2.async", "v1.search"):
            scripts = [x for x in lines(effective) if x.startswith(f"📰 News.{name}.request =")]
            self.assertEqual(len(scripts), 1, name)
            self.assertTrue('CountryCode="US"' in scripts[0], name)
        news = (ROOT / "module/AppleNews.sgmodule").read_text()
        mitm = next(x for x in lines(news) if x.startswith("hostname = %APPEND% "))
        for host in mitm.split("%APPEND% ")[1].split(", "):
            self.assertTrue(
                any(x.startswith("hostname = ") and host in x.split(", ") for x in lines(effective)),
                host,
            )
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
        # Pinned original iRingo LocationService 1.0.1 JavaScript, kept only on the devices.
        scripts = {
            "request": "7d5485f6420b8505e7636423a04bfd75bdded10e37b9f667cf958b6f5711658d",
            "response": "c3cbe06b7dc684d35c69018c732abd5ed67e4c63a31badeb7fa63fd81dd42284",
        }
        effective = cli("dump", "profile", "effective")
        for kind, expected in scripts.items():
            name = f"LocationService.{kind}.bundle.js"
            f = ROOT / "module" / name
            self.assertTrue(f.is_file() and not f.is_symlink(), name)
            self.assertEqual(hashlib.sha256(f.read_bytes()).hexdigest(), expected)
            self.assertTrue(f.samefile(Path(os.environ["SURGE_LOCAL_DIR"]) / name), name)
            self.assertEqual(effective.count("script-path=" + name), 1 if kind == "request" else 2)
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
