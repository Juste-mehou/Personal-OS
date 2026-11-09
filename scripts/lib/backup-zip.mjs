// Minimal reader and writer for the ZIP files Personal OS backups use (stored or deflated entries).
import zlib from 'node:zlib';
export function readZip(buffer){
 let end=-1;for(let i=buffer.length-22;i>=Math.max(0,buffer.length-65557);i--)if(buffer.readUInt32LE(i)===0x06054b50){end=i;break;}
 if(end<0)throw Error('This is not a ZIP file.');
 const count=buffer.readUInt16LE(end+10);let at=buffer.readUInt32LE(end+16);const files={};
 for(let n=0;n<count;n++){
  if(buffer.readUInt32LE(at)!==0x02014b50)throw Error('Damaged ZIP directory.');
  const method=buffer.readUInt16LE(at+10),size=buffer.readUInt32LE(at+20),nameLen=buffer.readUInt16LE(at+28),extra=buffer.readUInt16LE(at+30),comment=buffer.readUInt16LE(at+32),local=buffer.readUInt32LE(at+42);
  const name=buffer.toString('utf8',at+46,at+46+nameLen);
  const start=local+30+buffer.readUInt16LE(local+26)+buffer.readUInt16LE(local+28),data=buffer.subarray(start,start+size);
  files[name]=method===0?Buffer.from(data):method===8?zlib.inflateRawSync(data):(()=>{throw Error('Unsupported compression in '+name);})();
  at+=46+nameLen+extra+comment;
 }
 return files;
}


// Writes stored (uncompressed) entries; used by tests to build altered backups.
export function writeZip(files){
 const parts=[],dir=[];let offset=0;
 for(const [name,data] of Object.entries(files)){
  const n=Buffer.from(name),d=Buffer.from(data),crc=zlib.crc32(d),h=Buffer.alloc(30);
  h.writeUInt32LE(0x04034b50,0);h.writeUInt16LE(20,4);h.writeUInt32LE(crc,14);h.writeUInt32LE(d.length,18);h.writeUInt32LE(d.length,22);h.writeUInt16LE(n.length,26);
  const c=Buffer.alloc(46);c.writeUInt32LE(0x02014b50,0);c.writeUInt16LE(20,4);c.writeUInt16LE(20,6);c.writeUInt32LE(crc,16);c.writeUInt32LE(d.length,20);c.writeUInt32LE(d.length,24);c.writeUInt16LE(n.length,28);c.writeUInt32LE(offset,42);
  parts.push(h,n,d);dir.push(c,n);offset+=30+n.length+d.length;
 }
 const size=dir.reduce((t,b)=>t+b.length,0),e=Buffer.alloc(22);e.writeUInt32LE(0x06054b50,0);e.writeUInt16LE(dir.length/2,8);e.writeUInt16LE(dir.length/2,10);e.writeUInt32LE(size,12);e.writeUInt32LE(offset,16);
 return Buffer.concat([...parts,...dir,e]);
}
