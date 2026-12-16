"""Static checks plus optional health checks of the running Surge profile."""

import json
import os
import unittest
from pathlib import Path

from surge.apple import render
from surge.tests import test_apple

FIXTURE = """[General]
[Tailscale Home]
listen-port = 41641
allow-peer-access = true
[Tailscale Work]
listen-port = 41641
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


class RuntimeTest(unittest.TestCase):
    def test_home_port(self) -> None:
        for name in ("SurgeProMac.conf", "SurgePro.conf", "SurgeProTV.conf"):
            with self.subTest(device=name):
                result = render(FIXTURE, name)
                port = 41642 if name == "SurgeProMac.conf" else 41641
                self.assertIn(
                    f"[Tailscale Home]\nlisten-port = {port}\nallow-peer-access = true", result
                )
                self.assertIn("[Tailscale Work]\nlisten-port = 41641", result)
                self.assertEqual(render(result, name), result)
                custom = render(FIXTURE.replace("41641", "49999"), name)
                self.assertEqual(custom.count("listen-port = 49999"), 2)

    @unittest.skipUnless(
        os.environ.get("SURGE_CLOUD_DIR") and os.environ.get("SURGE_LOCAL_DIR"), "仅本机验收"
    )
    def test_deployed(self) -> None:
        self.assertFalse(getattr(test_apple.AppleTest, "__unittest_skip__", False))
        cloud = Path(os.environ["SURGE_CLOUD_DIR"])
        for directory in (cloud, Path(os.environ["SURGE_LOCAL_DIR"])):
            mac = (directory / "SurgeProMac.conf").read_text()
            self.assertTrue("listen-port = 41642" in test_apple.lines(mac))
        self.assertTrue(
            "listen-port = 41641" in test_apple.lines((cloud / "SurgePro.conf").read_text())
        )
        self.assertFalse("[Tailscale " in (cloud / "SurgeProTV.conf").read_text())
        runtime = json.loads(test_apple.cli("--raw", "proxy-runtime-status", "ts-home"))
        self.assertFalse(runtime["errors"])
        self.assertEqual(runtime["tailscale"]["state"], "ready")
        for key in ("udpV4", "udpV6"):
            self.assertEqual(runtime["tailscale"][key], "port 41642")
