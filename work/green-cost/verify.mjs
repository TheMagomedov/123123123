import {FileBlob, SpreadsheetFile} from '@oai/artifact-tool';
import assert from 'node:assert/strict';
const book=await SpreadsheetFile.importXlsx(await FileBlob.load('outputs/Смета-умной-теплицы.xlsx'));
const farm=book.worksheets.getItem('Теплица'),home=book.worksheets.getItem('Дом');
const v=(s,c)=>s.getRange(c).values[0][0];
function checkFarm(a,b,c){assert.deepEqual([v(farm,'D14'),v(farm,'E14'),v(farm,'C8')],[a,b,c])}
checkFarm(3,17,328962);
farm.getRange('C21').values=[[1]];book.recalculate();checkFarm(3,0,158541);
farm.getRange('C21').values=[[8]];home.getRange('E16').values=[[3923]];book.recalculate();checkFarm(3,17,336962);
home.getRange('E16').values=[[2923]];book.recalculate();checkFarm(3,17,328962);assert.equal(v(home,'F5'),108142);
console.log('Verified saved values, one-zone order, upstream price edit and restoration.');
