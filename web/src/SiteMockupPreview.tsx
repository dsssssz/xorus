import React from "react";

const layouts = [
  [/detail|детейл/i,"forma.auto","Детейлинг","Запись","Полировка|Керамика|Защита"],
  [/auto|авто/i,"motor.pro","Автосервис","Подбор ТО","Диагностика|Сервис|Запчасти"],
  [/barber|бьюти/i,"cut.club","Барбершоп","Записаться","Стрижка|Борода|Комплекс"],
  [/dental|медиц|клиник/i,"line.med","Семейная клиника","К врачу","Терапия|Педиатрия|Анализы"],
  [/gaming|кибер|saas/i,"arena.gg","Лига сезона","Участвовать","Турниры|Команды|Рейтинг"],
  [/coffee|кофе|общепит/i,"drip.cafe","Свежая обжарка","Меню","Эспрессо|Фильтр|Зерно"],
  [/school|школ|образов/i,"open.study","Онлайн-школа","Курсы","Дизайн|Код|Бизнес"],
  [/interior|дизайн|интерьер/i,"arch.studio","Студия интерьера","Проекты","Квартиры|Дома|Офисы"],
  [/accessories|e-commerce|магазин|торгов/i,"mono.store","Коллекция","В каталог","Сумки|Часы|Очки"],
] as const;

export function SiteMockupPreview({cover,niche}:{cover?:string;niche:string}) {
  const match=layouts.find(([pattern])=>pattern.test(cover||"")) ?? layouts.find(([pattern])=>pattern.test(niche));
  const [,domain,title,action,menu]=match ?? [null,"studio.site",niche,"Подробнее","Обзор|Услуги|Контакты"];
  const links=menu.split("|");
  const page=<div className="mock-page">
    <div><b>{domain.split(".")[0].toUpperCase()}</b><span>{links.join("　 ")}</span></div>
    <div className="mock-hero"><strong>{title}</strong><span>{action}　↗</span></div>
    <div className="mock-grid">{links.map((link,i)=><div key={link}>{link}<small>{action==="Записаться"?["10:00","12:30","15:00"][i]:action==="В каталог"?["5 900 ₽","8 900 ₽","3 400 ₽"][i]:"↗"}</small></div>)}</div>
  </div>;
  return <div aria-hidden="true" className="site-mock" data-design={domain}>
    <div className="mock-window"><div className="mock-address">● ● ●<span>{domain}</span></div>{page}</div>
    <div className="mock-phone">{page}</div>
  </div>;
}
