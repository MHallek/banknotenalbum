// Banknotenalbum encrypted backup v1: BNABK001 | salt16 | IV12 | AES-GCM ciphertext/tag.
const magic = new TextEncoder().encode('BNABK001');
const headerSize = 36;
const iterations = 600_000;
const algo = 'AES-GCM';
async function derive(passphrase: string, salt: Uint8Array<ArrayBuffer>) {
  const key = await crypto.subtle.importKey('raw',new TextEncoder().encode(passphrase),'PBKDF2',false,['deriveKey']);
  return crypto.subtle.deriveKey({name:'PBKDF2',hash:'SHA-256',salt,iterations},key,{name:algo,length:256},false,['encrypt','decrypt']);
}
export async function encryptedFile(file: Blob) {
  const first = new Uint8Array(await file.slice(0,magic.length).arrayBuffer());
  return first.length===magic.length && magic.every((b,i)=>first[i]===b);
}
export async function encryptBackup(file: Blob, passphrase: string) {
  if (passphrase.length<16 || passphrase.length>512) throw new Error('Wähle eine Backup-Passphrase mit mindestens 16 Zeichen.');
  const salt=crypto.getRandomValues(new Uint8Array(16));
  const iv=crypto.getRandomValues(new Uint8Array(12));
  const header=new Uint8Array(headerSize);
  header.set(magic);header.set(salt,8);header.set(iv,24);
  const data=await crypto.subtle.encrypt({name:algo,iv,additionalData:header},await derive(passphrase,salt),await file.arrayBuffer());
  return new Blob([header,data],{type:'application/octet-stream'});
}
export async function decryptBackup(file: Blob, passphrase: string, maxPlainBytes: number) {
  if (file.size>maxPlainBytes+headerSize+16) throw new Error('Die Backup-Datei ist zu groß für den Import.');
  if (file.size<headerSize+16 || !await encryptedFile(file)) throw new Error('Unbekanntes oder unvollständiges verschlüsseltes Backup.');
  if (!passphrase || passphrase.length>512) throw new Error('Gib die Backup-Passphrase ein.');
  const header=new Uint8Array(await file.slice(0,headerSize).arrayBuffer());
  const salt=header.slice(8,24), iv=header.slice(24);
  try {
    const data=await crypto.subtle.decrypt({name:algo,iv,additionalData:header},await derive(passphrase,salt),await file.slice(headerSize).arrayBuffer());
    return new Blob([data],{type:'application/json'});
  } catch { throw new Error('Backup lässt sich nicht öffnen: falsche Passphrase oder beschädigte Datei.'); }
}
