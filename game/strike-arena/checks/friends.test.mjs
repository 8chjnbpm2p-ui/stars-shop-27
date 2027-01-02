import test from 'node:test';
import assert from 'node:assert/strict';
import {friendsRequest,FRIENDS_ROUTE} from '../src/friends.js';
const api={initData:'user=%7B%22id%22%3A1%7D&hash=signed&auth_date=1'};
const endpoint='https://example.test';
const value={registered:false,friends:[],incoming:[],outgoing:[],invites:[]};
test('friends request sends signed auth only in header; no cookies',async()=>{
  let called=0;
  const result=await friendsRequest({api,endpoint,packet:{action:'sync',status:'lobby'},fetcher:async(url,options)=>{
    called++;
    assert.equal(url,endpoint+FRIENDS_ROUTE);
    assert.equal(options.headers['X-Telegram-Init-Data'],api.initData);
    assert.equal(options.credentials,'omit');
    assert.deepEqual(JSON.parse(options.body),{action:'sync',status:'lobby'});
    return {ok:true,json:async()=>value};
  }});
  assert.equal(called,1);
  assert.deepEqual(result,value);
});
test('friends never contacts server without signed Telegram initData or HTTPS',async()=>{
  let called=0;const fetcher=async()=>{called++};
  await assert.rejects(friendsRequest({api:{initData:'guest'},endpoint,packet:{},fetcher}),/Telegram/);
  await assert.rejects(friendsRequest({api,endpoint:'http://example.test',packet:{},fetcher}),/Сервер/);
  assert.equal(called,0);
});
test('friends returns error rather than parsing invalid or unsuccessful response',async()=>{
  await assert.rejects(friendsRequest({api,endpoint,packet:{},fetcher:async()=>({ok:false,json:async()=>({error:'Недоступно'})})}),/Недоступно/);
  await assert.rejects(friendsRequest({api,endpoint,packet:{},fetcher:async()=>({ok:true,json:async()=>({registered:true})})}),/Сервер/);
});
