import http from 'node:http';
http.createServer((req,res)=>{
  const conn=http.request({hostname:'127.0.0.1',port:8793,path:req.url,method:req.method,headers:{...req.headers,host:'127.0.0.1:8793','oai-authenticated-user-id':'local-demo'}},up=>{res.writeHead(up.statusCode,up.headers);up.pipe(res)});
  conn.on('error',()=>{res.writeHead(502);res.end()});req.pipe(conn)
}).listen(8794,'127.0.0.1');
