const {MongoMemoryReplSet}=require('mongodb-memory-server-core')
MongoMemoryReplSet.create({replSet:{count:1},instanceOpts:[{ip:'127.0.0.1'}]}).then(local=>{
process.env.MONGODB_URI=local.getUri()
process.env.BETTER_AUTH_SECRET=require('node:crypto').randomBytes(48).toString('hex')
const assert=require('node:assert/strict')
process.env.NODE_ENV='test'
process.env.CLIENT_ORIGIN='http://localhost:3000'
const {app}=require('./dist/index')
const {db,client,indexes,users,items}=require('./dist/services/database')
const {randomBytes}=require('node:crypto')
const server=app.listen(0,'127.0.0.1')
async function run(){
 await indexes()
 const password=randomBytes(20).toString('hex')+'Aa'
 async function actor(role){
 let cookie=''
 const email=randomBytes(10).toString('hex')+'@example.invalid'
 async function call(url,body,status=200,method=body?'POST':'GET',headers={}){
 const r=await fetch('http://127.0.0.1:'+server.address().port+'/api/'+url,{method,headers:{origin:process.env.CLIENT_ORIGIN,'content-type':'application/json',cookie,...headers},body:body&&JSON.stringify(body)})
 const data=await r.json().catch(()=>({}))
 if(r.status!==status)throw Error(url+' expected '+status+' received '+r.status+' '+(data.code||''))
 if(r.headers.getSetCookie().length)cookie=r.headers.getSetCookie().map(x=>x.split(';')[0]).join('; ')
 return data
 }
 await call('me',null,401)
 const info={name:'Test '+role,email,password}
 await call('auth/sign-up/email',{...info,password:'weak'},422)
 await call('auth/sign-up/email',{...info,role:'admin'},422)
 await call('auth/sign-up/email',info)
 await call('onboard',{role:'admin'},422)
 await call('onboard',{role:role==='admin'?'customer':role})
 await call('onboard',{role:'vendor'},409)
 if(role==='admin')await users.updateOne({email},{$set:{role}})
 await call('profile',{subscriptionPlan:'premium',name:'Test'},422,'PATCH')
 await call('me',null,401,'GET',{authorization:'Bearer bogus'})
 await call('auth/sign-out',{})
 await call('me',null,401)
 await call('auth/sign-in/email',{email,password})
 const me=await call('me')
 assert.equal(me.role,role)
 console.log(role,'session verified')
 return {call,me}
 }
 const v=await actor('vendor'),c=await actor('customer'),a=await actor('admin')
 // more
}
run().then(()=>console.log('PASS')).catch(e=>{console.error(e.message.startsWith('auth/')||e.message.includes(' expected ')?e.message:e.name);process.exitCode=1}).finally(async()=>{
 server.close()
 await client.close();await local.stop()
})
}).catch(e=>{console.log(e.name);process.exitCode=1})
