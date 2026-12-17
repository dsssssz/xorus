// Immediate feedback in the browser. The Worker also applies the private KV rules.
export function contactWarning(input:string){
  const text=input.normalize("NFKC").replace(/[\p{Cf}\p{M}]/gu,"").toLowerCase();
  if(/https?\s*:\s*\/\/|www\.|(?:^|[^\p{L}\d])(?:t\.me|wa\.me|vk\.com)\/|@[\p{L}\d_.-]{3,}|(?:\d[ ().+–-]*){10}/u.test(text))
    return "Убери контакты и ссылки. Общаться можно в чате XORUS.";
  return "";
}

export function riskWarning(input:string) {
  const text=input.normalize("NFKC").replace(/[\p{Cf}\p{M}]/gu,"").toLowerCase().replace(/\s+/gu," ");
  if(/предоплат[ауые]\s+(?:на|по)\s+(?:номер|карт)|(?:оплати(?:ть)?|внес(?:и|ти)|переве(?:ди|сти)|отправь)\s+(?:залог|взнос|предоплату)|(?:код|пароль)\s+из\s+(?:смс|sms)|(?:cvv|cvc)\s*(?:код|карты|\d{3})/u.test(text))
    return "Не передавай коды и данные карты. Для работы в XORUS не нужно платить залог или взнос.";
  if(/личн[ауюой]+\s+встреч|встретимся\s+у\s+|при(?:ехать|езжай)\s+(?:домой|в офис)|(?:пришли|скинь|отправь)\s+(?:свой )?(?:домашний адрес|фото паспорта|геолокацию)/u.test(text))
    return "В XORUS работают удалённо. Не договаривайся о встрече и не отправляй адрес или документы.";
  return "";
}
export function listingWarning(value: string) {
  return contactWarning(value)||riskWarning(value);
}
