import json
from pathlib import Path
base=Path('work/kaplya-2ha-plan'); full=json.loads((base/'controls.json').read_text()); new=[]
for i in [0,7]:
 row=dict(full[i]);row['reusedFieldItem']=row['item'];row['note']=('Переносится из комнаты в полевой шкаф. Уже учтено в общей смете один раз. '+('На сухом стенде эта кнопка временно имитирует импульс счётчика; перед полевой работой функция «Сброс». ' if i==7 else ''))+row['note'];new.append(row)
for item,q,u,p,quality,url,note in [
 ('Адаптер в розетку Mean Well GST25E24-P1J с переходником на провода, Wiren Board',1,'компл.',1160,'карточка','https://wirenboard.com/ru/product/power-supply-24V/','Закрытый адаптер 24 В DC, 1 А; P1J 5,5×2,1. Продавец включает переходник на провода; уточнить наличие клеммного приёмного гнезда в комплекте. На PLC до 8 Вт и одну горящую лампу имеется запас. Не используется для катушки 24 В AC.'),
 ('Индикатор зелёный IEK AD22DS BLS10-ADDS-024-K06, 24 В AC/DC',8,'шт',152.34,'карточка','https://www.tinko.ru/catalog/product/307846/','Наклейки 1–8: по одному индикатору на условную зону. Первая проба возможна с 1 лампой; на полном стенде 8, загорается только выбранная.'),
 ('Монтажная основа, DIN-рейка, короткие провода и клеммы, кабель данных для ПР103',1,'компл.',1400,'ориентир','https://owen.ru/product/pr103','Только низковольтная сторона. Провод USB с передачей данных под разъём конкретной ПР103 или Ethernet к своей локальной сети. Резерв на адаптер гнездо 5,5×2,1 с клеммами, если он отсутствует в поставке.')]:
  new.append(dict(item=item,stage='trial',qty=q,pilotQty=q,unit=u,price=p,quality=quality,url=url,note=note))
(base/'home.json').write_text(json.dumps(new, ensure_ascii=False,indent=2)+'\n');print([(st,round(sum(x['price']*x['qty'] for x in new if x['stage']==st),2)) for st in ('field','trial')])
