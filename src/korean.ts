/** 이름 뒤에 이/가를 붙인다. 한글로 끝나지 않으면 받침을 알 수 없어 둘 다 적는다. */
export function subject(name: string): string {
  const code = name.charCodeAt(name.length - 1) - 0xac00;
  if (code < 0 || code > 11171) return `${name}이(가)`;
  return name + (code % 28 === 0 ? '가' : '이');
}
