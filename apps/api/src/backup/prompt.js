import readline from 'node:readline/promises';

/** Hỏi 1 dòng bình thường (vd: gõ YES để xác nhận) */
export async function askLine(question) {
  const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
  try {
    return (await rl.question(question)).trim();
  } finally {
    rl.close();
  }
}

/**
 * Hỏi mật khẩu KHÔNG hiện ký tự lên màn hình (không lưu vào lịch sử lệnh, không nằm trong file nào).
 * Bắt buộc chạy trong Terminal thật (TTY).
 */
export function askHidden(question) {
  const stdin = process.stdin;
  if (!stdin.isTTY) return Promise.reject(new Error('Hãy chạy lệnh này trong Terminal để nhập mật khẩu'));

  return new Promise((resolve, reject) => {
    let value = '';
    process.stdout.write(question);
    stdin.setRawMode(true);
    stdin.resume();
    stdin.setEncoding('utf8');

    const done = (err) => {
      stdin.off('data', onData);
      stdin.setRawMode(false);
      stdin.pause();
      process.stdout.write('\n');
      if (err) reject(err);
      else resolve(value);
    };
    const onData = (text) => {
      for (const ch of text) {
        if (ch === '\r' || ch === '\n') return done();
        if (ch === '\u0003') return done(new Error('Đã hủy'));
        if (ch === '\u007f' || ch === '\b') value = value.slice(0, -1);
        else if (ch >= ' ') value += ch;
      }
    };
    stdin.on('data', onData);
  });
}
