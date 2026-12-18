import { randomBytes, createHash, scrypt as derive, timingSafeEqual } from 'node:crypto'
import { promisify } from 'node:util'
const scrypt = promisify(derive)
export const token = () => randomBytes(32).toString('base64url')
export const hashToken = (value:string) => createHash('sha256').update(value).digest('hex')
export async function hashPassword(password:string) {
 if(password.length<12 || password.length>128) throw new Error('Password must be 12–128 characters')
 const salt=randomBytes(16).toString('hex')
 const key=await scrypt(password,salt,64) as Buffer
 return 'scrypt:'+salt+':'+key.toString('hex')
}
export async function verifyPassword(password:string, stored:string|null) {
 if(password.length>128) return false
 const parts=stored?.split(':') ?? []
 const salt=parts[1] && /^[a-f0-9]{32}$/.test(parts[1]) ? parts[1] : '00000000000000000000000000000000'
 const expected=parts[2] && /^[a-f0-9]{128}$/.test(parts[2]) ? Buffer.from(parts[2],'hex') : Buffer.alloc(64)
 const actual=await scrypt(password,salt,64) as Buffer
 return parts[0]==='scrypt' && timingSafeEqual(actual,expected)
}
