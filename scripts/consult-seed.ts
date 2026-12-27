import type {XorusDB} from "../worker/src/index";

export function seedConsult(db:XorusDB){
  for(const [name,title,price,days] of [
    ["Саша","Бот для записи на занятия",1800,1],
    ["Марк","ТГ-бот с каталогом товаров",3200,3],
    ["Женя","Бот для заявок и уведомлений",4800,5],
    ["Соня","Бот для опросов в Telegram",2500,2],
  ] as const){
    const id=db.run("INSERT INTO users(login,name,role,consent,demo,created_at) VALUES(?,?,'teen',1,1,?)",crypto.randomUUID(),name,Date.now());
    const details=[title,"Telegram на Python и aiogram. Меню, хранение данных и инструкция по запуску.","ТГ-боты",price,days,Date.now()-days*60000];
    db.run("INSERT INTO services(teen_id,title,descr,cat,price,days,created_at) VALUES(?,?,?,?,?,?,?)",id,...details);
    db.run("INSERT INTO tasks(customer_id,title,descr,cat,price,days,created_at) VALUES(2,?,?,?,?,?,?)",...details);
    db.run("INSERT INTO reviews(deal_id,author,recipient,score,note,created_at) VALUES(?,2,?,?,'Всё по заданию',?)",-id,id,days===5?5:days===1?3:4,Date.now());
  }
}
