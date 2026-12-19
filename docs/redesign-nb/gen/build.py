import re,json,os
# Пути относительно репозитория; иконки Phosphor: npm pack @phosphor-icons/core && tar xzf ... -> PH_DIR
HERE=os.path.dirname(os.path.abspath(__file__))
PH=os.environ.get('PH_DIR','/tmp/ph/package')
t=open(os.path.join(HERE,'tpl.html')).read()
def icon(m):
    n,s=m.group(1),m.group(2)
    svg=open(f'{PH}/assets/fill/{n}-fill.svg').read()
    inner=re.search(r'<svg[^>]*>(.*)</svg>',svg,re.S).group(1)
    inner=re.sub(r'<(\w+)([^>]*)/>',r'<\1\2></\1>',inner)
    return f'<svg width="{s}" height="{s}" viewBox="0 0 256 256" fill="currentColor" aria-hidden="true">{inner}</svg>'
t=re.sub(r'@@([a-z-]+):(\d+)@@',icon,t)
ids=['afa82224792c29b130dc79cbb543bb8d','b50332cdef77270fff0081e8153334a4','91a831c1071bf6cdece4ba4868aa9376','55f4fe0bbfee708b9f8957a46d70a678','b76192067913d06b370c02e6e15429a1','b7205e9d2bb8ca5281719dd523893245','3bef22a7be68d69bcb3a5d662a96d4f4','5888c2c658f0487ab572192b3a81ef36','e02bbbbef02a9c4ca895771915e4d811','f9a7b1994b5dd8a5e3d6199d90e5eecb']
data=[("Casa Carina",4,"Светлые апартаменты в самом центре с панорамным видом на море.","#fda4af"),
("Apartments with an awesome view",4,"Панорамный вид на побережье из каждого окна.","#c4b5fd"),
("Harmony Suite",2,"Элегантный люкс для пар.","#6ee7b7"),
("Royal Suite",4,"Премиальные апартаменты с захватывающим видом.","#fde047"),
("Vintage Room",2,"Комната в историческом стиле с подлинными деталями интерьера.","#f9a8d4"),
("Central Room",2,"Комфортная комната в самом центре, рядом с мишленовским рестораном и пляжем.","#93c5fd"),
("Orange Room",2,"Яркая комната с солнечным настроением.","#fdba74"),
("Solo Room",1,"Идеально для соло-путешественников — продуманный минимализм и уютная атмосфера.","#a5b4fc"),
("Bunkbed Room",2,"Двухъярусная кровать и компактное пространство — отличный вариант для друзей или бюджетного отдыха.","#67e8f9"),
("Villa in Ravello",6,"Роскошная вилла в Равелло с потрясающим видом на горы и море.","#5eead4")]
A=[{"t":d[0],"g":d[1],"d":d[2],"tint":d[3],"p":"Равелло" if "Ravello" in d[0] else "Атрани","img":"/_blob/"+i} for d,i in zip(data,ids)]
t=t.replace('__APTS__',json.dumps(A,ensure_ascii=False)).replace('__N__',str(len(A)))
PK=[["Где оставить машину на побережье","Транспорт"],["Золотой час в Атрани","Фото"],["Да, монетку действительно подкидывают","«Орёл и решка»"],["Как купить билет на автобус","Транспорт"],["Долина Трамонти: вино и моцарелла","Еда и вино"],["Закат на набережной","Места"],["Парковаться здесь реально сложно","Транспорт"],["Локальные хозяйства","Еда и вино"],["Панорама двух городков","Тропы и виды"],["От Сорренто до Равелло за один день","Маршруты"],["Интересные факты об Атрани","Жизнь города"],["Как сэкономить деньги и нервы","Советы"]]
t=t.replace('__PICKS__',json.dumps(PK,ensure_ascii=False))
for fn,sf in [('Main.dc.html','Noto Serif Display')]:
    open(os.path.join(HERE,'..','prototype',fn),'w').write(t.replace('__SERIF__',sf))
print(len(t), 'missing' if '@@' in t else 'ok')
