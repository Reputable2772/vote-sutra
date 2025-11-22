export function arrayBufferToBase64(buf) {
  const bytes = new Uint8Array(buf)
  let binary = ''
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i])
  }
  return btoa(binary)
}

export function base64ToArrayBuffer(base64) {
  const binaryString = atob(base64)
  const len = binaryString.length
  const bytes = new Uint8Array(len)
  for (let i = 0; i < len; i++) {
    bytes[i] = binaryString.charCodeAt(i)
  }
  return bytes.buffer
}

export function formatAsPem(base64, type) {
  const lines = base64.match(/.{1,64}/g) || []
  return `-----BEGIN ${type}-----\n${lines.join('\n')}\n-----END ${type}-----\n`
}

export function pemToArrayBuffer(pem) {
  const cleaned = pem.replace(/-----BEGIN[^-]+-----/g, '')
    .replace(/-----END[^-]+-----/g, '')
    .replace(/\s+/g, '')
  return base64ToArrayBuffer(cleaned)
}

export async function generateRsaKeypair() {
  const keyPair = await window.crypto.subtle.generateKey(
    {
      name: 'RSASSA-PKCS1-v1_5',
      modulusLength: 4096,
      publicExponent: new Uint8Array([0x01, 0x00, 0x01]),
      hash: 'SHA-256',
    },
    true,
    ['sign', 'verify']
  )

  const publicSpki = await crypto.subtle.exportKey('spki', keyPair.publicKey)
  const privatePkcs8 = await crypto.subtle.exportKey('pkcs8', keyPair.privateKey)

  const publicDerB64 = arrayBufferToBase64(publicSpki)
  const privateDerB64 = arrayBufferToBase64(privatePkcs8)

  const publicPem = formatAsPem(publicDerB64, 'PUBLIC KEY')
  const privatePem = formatAsPem(privateDerB64, 'PRIVATE KEY')

  const publicPemB64 = btoa(publicPem)

  window._lastPrivatePem = privatePem

  return { keyPair, publicPem, privatePem, publicPemB64 }
}

export async function signMessage(privateKey, message) {
  const enc = new TextEncoder()
  const data = enc.encode(message)
  const signatureBuf = await crypto.subtle.sign(
    { name: 'RSASSA-PKCS1-v1_5' },
    privateKey,
    data
  )
  return arrayBufferToBase64(signatureBuf)
}
