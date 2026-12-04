import { test } from "node:test";
import assert from "node:assert/strict";
import { isPublicAddress, blockedHostname } from "../src/lib/netguard.ts";
import { assertPublicUrl } from "../src/lib/posts.ts";

test("non-public IPv4 and IPv6 ranges are refused, in every spelling", () => {
  const blocked = [
    "127.0.0.1", "10.1.2.3", "172.16.0.1", "172.31.255.255", "192.168.1.1", "169.254.169.254", "100.64.0.1", "0.0.0.0",
    "198.18.0.1", "198.19.255.255", "192.0.2.1", "224.0.0.1", "255.255.255.255",
    "::1", "::", "fc00::1", "fd12:3456::1", "fe80::1", "ff02::1", "2001:db8::1",
    "::ffff:127.0.0.1", "::ffff:7f00:1", "::ffff:a9fe:a9fe", "::127.0.0.1", "64:ff9b::7f00:1", "64:ff9b::a9fe:a9fe", "2002:7f00:1::",
  ];
  for (const ip of blocked) assert.equal(isPublicAddress(ip), false, ip);
  for (const ip of ["8.8.8.8", "142.250.72.14", "172.32.0.1", "198.20.0.1", "2606:4700:4700::1111", "::ffff:8.8.8.8", "64:ff9b::808:808"]) {
    assert.equal(isPublicAddress(ip), true, ip);
  }
  assert.equal(isPublicAddress("not-an-ip"), false);
});

test("internal hostnames are refused", () => {
  for (const h of ["localhost", "api.localhost", "printer.local", "metadata.google.internal", "metadata", "nas.lan"]) assert.equal(blockedHostname(h), true, h);
  assert.equal(blockedHostname("www.hec.gov.pk"), false);
});

test("links are checked on the literal host and every resolved address", async () => {
  const resolveTo = (...addrs: string[]) => (async () => addrs.map((address) => ({ address, family: address.includes(":") ? 6 : 4 }))) as never;
  await assert.rejects(assertPublicUrl("http://2130706433/"), /can't be opened/, "decimal 127.0.0.1");
  await assert.rejects(assertPublicUrl("http://0x7f.0.0.1/"), /can't be opened/);
  await assert.rejects(assertPublicUrl("http://[::ffff:7f00:1]/"), /can't be opened/);
  await assert.rejects(assertPublicUrl("http://user:pw@example.com/"), /can't be opened/);
  await assert.rejects(assertPublicUrl("http://example.com:8080/"), /normal web links/);
  await assert.rejects(assertPublicUrl("file:///etc/passwd"), /normal web links/);
  await assert.rejects(assertPublicUrl("https://rebind.example/", resolveTo("93.184.216.34", "10.0.0.5")), /can't be opened/, "one private answer is enough");
  await assert.rejects(assertPublicUrl("https://nat64.example/", resolveTo("64:ff9b::a9fe:a9fe")), /can't be opened/);
  const ok = await assertPublicUrl("https://scholarship.example/apply", resolveTo("93.184.216.34"));
  assert.equal(ok.hostname, "scholarship.example");
});
