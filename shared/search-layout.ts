const latin="qwertyuiop[]asdfghjkl;'zxcvbnm,.";
const russian="йцукенгшщзхъфывапролджэячсмитьбю";

export function alternateKeyboardWord(word:string) {
  return /^[a-z]{3,}$/.test(word) ? Array.from(word,char=>russian[latin.indexOf(char)]).join("") : word;
}
