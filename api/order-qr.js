const QRCode = require('qrcode');

module.exports = async function orderQr(req, res) {
  const { order } = req.query;
  if (req.method !== 'GET' || typeof order !== 'string' || !/^ESS-\d{10,16}$/.test(order)) {
    return res.status(400).end();
  }
  const url = new URL('/', 'https://www.myessentra.live');
  url.searchParams.set('track', order);
  const png = await QRCode.toBuffer(url.href, {width:240, margin:4, errorCorrectionLevel:'M'});
  res.setHeader('Content-Type', 'image/png');
  res.setHeader('Cache-Control', 'public, max-age=86400');
  return res.status(200).send(png);
};
