import fs from 'node:fs/promises';
import {decodeHTML} from 'entities';
const items=new Map();
let date='',modified='';
let pages=1;
for(let p=1;p<=pages;p++){
 const url='https://blogs.donnaalxia.com/wp-json/wp/v2/posts?per_page=100&page='+p+'&_fields=id,slug,title,categories,date,modified';
 const response=await fetch(url,{headers:{Accept:'application/json','User-Agent':'DonnaAlxia/1.0 (catalog refresh)'},signal:AbortSignal.timeout(20000)});
 if(!response.ok)throw new Error('HTTP '+response.status);
 pages=Number(response.headers.get('X-WP-TotalPages'));
 if(!Number.isInteger(pages)||pages<1||pages>1000)throw new Error('Unexpected number of pages');
 for(const row of await response.json()){
   if(!Number.isInteger(row.id)||!row.title?.rendered||!row.slug||!Array.isArray(row.categories))throw Error('Missing fields');
   if(typeof row.date==='string'&&row.date>date)date=row.date;
   if(typeof row.modified==='string'&&row.modified>modified)modified=row.modified;
   items.set(row.id,{id:row.id,title:decodeHTML(row.title.rendered.replace(/<[^>]+>/g,'')),categories:row.categories,slug:decodeURIComponent(row.slug).toLowerCase()});
 }
}
if(items.size<100)throw Error('Unexpectedly small index');
const stamp=/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d$/;
if(!stamp.test(date)||!stamp.test(modified))throw Error('Missing dates');
await fs.writeFile(new URL('../src/catalog.json',import.meta.url),JSON.stringify([...items.values()]));
await fs.writeFile(new URL('../src/catalog-date.json',import.meta.url),JSON.stringify({date,modified})+'\n');
console.log(items.size+' articles indexed, newest '+date+', last edit '+modified+'.');
