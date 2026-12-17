// Fast feedback before submission. The Worker repeats the check with the private rules.
export function listingWarning(value: string) {
  const text=value.normalize("NFKC").replace(/[\u200b-\u200f\ufeff]/g,"").toLowerCase();
  if(/https?:\/\/|www\.|t\.me\/|@[\w.]{3,}|(?:\d[ ().+–-]*){10}/u.test(text)) return "Убери контакты и ссылки. Общаться можно в чате XORUS.";
  if(/предоплат[ауые]\s+(?:на|по)\s+(?:номер|карт)|(?:оплатить|внести|перевести)\s+(?:залог|взнос)|код\s+из\s+(?:смс|sms)/u.test(text)) return "Не запрашивай залоги, переводы или коды подтверждения.";
  if(/личн[ауюой]+\s+встреч|встретимся\s+у\s+|приехать\s+(?:домой|в офис)/u.test(text)) return "В XORUS можно предлагать только удалённую работу.";
  return "";
}
