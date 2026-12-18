const LyriaCrypto = (() => {
  const encoder = new TextEncoder();
  const decoder = new TextDecoder();

  function bufToB64(buf) {
    let s = "";
    const bytes = new Uint8Array(buf);
    for (let i = 0; i < bytes.length; i++) s += String.fromCharCode(bytes[i]);
    return btoa(s);
  }

  function b64ToBuf(b64) {
    const s = atob(b64);
    const bytes = new Uint8Array(s.length);
    for (let i = 0; i < s.length; i++) bytes[i] = s.charCodeAt(i);
    return bytes.buffer;
  }

  async function generateEphemeral() {
    const kp = await crypto.subtle.generateKey(
      { name: "ECDH", namedCurve: "P-256" },
      true,
      ["deriveKey"]
    );
    const rawPub = await crypto.subtle.exportKey("raw", kp.publicKey);
    return { keyPair: kp, publicB64: bufToB64(rawPub) };
  }

  async function importServerPublic(publicB64) {
    const raw = b64ToBuf(publicB64);
    return crypto.subtle.importKey(
      "raw",
      raw,
      { name: "ECDH", namedCurve: "P-256" },
      false,
      []
    );
  }

  async function deriveSecret(privateKey, serverPublicKey) {
    return crypto.subtle.deriveKey(
      { name: "ECDH", public: serverPublicKey },
      privateKey,
      { name: "AES-GCM", length: 256 },
      false,
      ["encrypt", "decrypt"]
    );
  }

  async function encrypt(secret, text) {
    const iv = crypto.getRandomValues(new Uint8Array(12));
    const ct = await crypto.subtle.encrypt(
      { name: "AES-GCM", iv },
      secret,
      encoder.encode(text)
    );
    return { iv: bufToB64(iv.buffer), data: bufToB64(ct) };
  }

  async function decrypt(secret, ivB64, dataB64) {
    const pt = await crypto.subtle.decrypt(
      { name: "AES-GCM", iv: new Uint8Array(b64ToBuf(ivB64)) },
      secret,
      b64ToBuf(dataB64)
    );
    return decoder.decode(pt);
  }

  async function createSession(serverPublicB64) {
    const eph = await generateEphemeral();
    const serverPub = await importServerPublic(serverPublicB64);
    const secret = await deriveSecret(eph.keyPair.privateKey, serverPub);
    return {
      secret,
      publicB64: eph.publicB64,
      encrypt: (text) => encrypt(secret, text),
      decrypt: (iv, data) => decrypt(secret, iv, data)
    };
  }

  return { createSession, generateEphemeral, importServerPublic, deriveSecret, encrypt, decrypt, bufToB64, b64ToBuf };
})();

if (typeof module !== "undefined" && module.exports) {
  module.exports = LyriaCrypto;
}
