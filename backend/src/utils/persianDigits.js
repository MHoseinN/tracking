function toPersianDigits(value) {
  return String(value ?? '').replace(/[0-9\u0660-\u0669]/g, (digit) => {
    const code = digit.charCodeAt(0);
    const index = code >= 0x660 ? code - 0x660 : Number(digit);
    return '۰۱۲۳۴۵۶۷۸۹'[index];
  });
}

module.exports = { toPersianDigits };
