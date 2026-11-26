// Serveur SMTP local minimal (test d'intégration) : capture les messages reçus.
const net = require('node:net');
const fs = require('node:fs');

const OUT = 'C:/tmp/smtp-captured.json';
const messages = [];

const server = net.createServer((sock) => {
  let inData = false;
  let dataBuf = '';
  sock.write('220 local-test ESMTP ready\r\n');
  sock.on('data', (chunk) => {
    const text = chunk.toString('utf8');
    if (inData) {
      dataBuf += text;
      if (dataBuf.includes('\r\n.\r\n')) {
        inData = false;
        messages.push(dataBuf.slice(0, dataBuf.indexOf('\r\n.\r\n')));
        fs.writeFileSync(OUT, JSON.stringify(messages, null, 2));
        dataBuf = '';
        sock.write('250 OK queued\r\n');
      }
      return;
    }
    for (const line of text.split('\r\n')) {
      if (!line) continue;
      const cmd = line.toUpperCase();
      if (cmd.startsWith('EHLO')) sock.write('250-local-test\r\n250 SIZE 10240000\r\n');
      else if (cmd.startsWith('HELO')) sock.write('250 local-test\r\n');
      else if (cmd.startsWith('MAIL FROM') || cmd.startsWith('RCPT TO') || cmd.startsWith('RSET') || cmd.startsWith('NOOP')) sock.write('250 OK\r\n');
      else if (cmd.startsWith('DATA')) { inData = true; dataBuf = ''; sock.write('354 End data with <CR><LF>.<CR><LF>\r\n'); }
      else if (cmd.startsWith('QUIT')) { sock.write('221 Bye\r\n'); sock.end(); }
      else sock.write('250 OK\r\n');
    }
  });
  sock.on('error', () => {});
});

server.listen(2525, '127.0.0.1', () => {
  fs.writeFileSync(OUT, '[]');
  console.log('fake SMTP listening on 127.0.0.1:2525');
});
