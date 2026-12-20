const fs = require('node:fs');
const path = require('node:path');
const Database = require('better-sqlite3');
const { getDatabasePath, getBackupDir } = require('../src/db/paths');

const tags = {
  1:'a7iv',2:'a7iii',3:'a7riii',4:'fx3 cage',5:'fx9',6:'ex3',7:'nx5',8:'5div',9:'5diii',10:'80d',
  11:'sigma 14',12:'sigma 35',13:'sigma 50',14:'sigma 85',15:'canon 70 200',16:'canon 24 70',
  17:'canon 24 105',18:'canon 16 35 iii',19:'canon 8 15',20:'canon 100 macro',21:'canon 85',
  22:'canon 50',23:'sony 70 200',24:'sony 24 70',25:'sony 24 105',26:'sony 16 35',
  27:'sony 90 macro',29:'sony 50',30:'zoom h6',31:'zoom h8',32:'zoom f8',33:'lark m2',
  34:'lav mic',35:'hand mic',36:'mini shotgun',37:'shotgun 416',38:'shotgun 66',39:'head mic',
  40:'headphone',41:'sachtler',42:'sachtler ace',43:'sachtler 12',45:'monopod',46:'monopod head',
  48:'canon 18 135',49:'c stand',50:'arc tripod',54:'softbox',56:'parabolic',58:'pj mount',
  59:'projection 60',60:'projection 300',61:'forza 300c',62:'forza 300b',63:'forza 500b',
  64:'forza 500c',65:'forza 60b',66:'forza 60c',67:'forza 120c',68:'dedolight',69:'round smd',
  70:'fresnel 60',71:'fresnel 300',75:'ronin rs2',76:'ronin rs3',77:'ronin rs4',78:'gopro max',
  79:'gopro 12',80:'gopro 11',81:'gopro 10',82:'gopro 9',87:'sony charger',88:'canon charger',
  89:'fx3 no cage',90:'a7sii',91:'80d kit',92:'camera fan',93:'sony card 64',94:'sd 64',
  95:'sd 128',96:'micro sd 128',97:'cf 80',98:'cf 160',99:'card reader',100:'cf reader',
  101:'v90 256',102:'micro sd 64',105:'vlock dual charger',106:'vlock charger',
  107:'sony dual charger',108:'metabones mount',109:'nd 77',110:'nd 82',111:'canon 16 35 ii',
  115:'reflector',116:'flag set',117:'frame rod',118:'light stand 800',119:'sun reflector',
  120:'supervisor',121:'c clamp',122:'alligator clip',123:'american clamp',124:'spigot 800',
  125:'hex spigot',126:'nanlite double clamp',127:'power cable',128:'power reel',129:'sandbag',
  131:'color filter',133:'white backdrop',134:'black backdrop',135:'green backdrop',
  136:'chroma reflector',137:'forza 500',138:'forza 300',139:'nanlink',140:'mixpanel 150',
  141:'pavo slim 120c',143:'westcott 40 55 rgb',144:'westcott 40 75',145:'westcott 40 55',
  147:'nanlite tube 120',148:'nanlite tube 60',149:'nanlite tube 60x',150:'nanlite tube 30',
  151:'flexi 120',152:'flexi 60',153:'flexi 45',154:'light 2000w',155:'light 800',156:'light 300',
  157:'aputure bulb',161:'director monitor',162:'monitor 7',163:'shogun monitor',
  164:'hollyland 4k',165:'hollyland wireless',166:'vaxis wireless',167:'vaxis 4k',
  168:'converter',169:'capture card',170:'blackmagic switcher',171:'hdmi switcher 3',
  172:'projector',173:'sdi short',174:'sdi long',175:'hdmi short',176:'hdmi 4k',177:'hdmi long',
  178:'sdi reel',179:'gopro 8',180:'gopro 7',183:'sony 70 200 ii',186:'aa charger',
  187:'desktop mic stand',188:'audio cable',191:'sigma 24',193:'flex arm',194:'chest mount',
  195:'head mount',196:'photo tripod'
};

const names = {
  1:'دوربین آلفا ۷ مارک ۴',2:'دوربین آلفا ۷ مارک ۳',3:'دوربین آلفا ۷ آر مارک ۳',
  4:'دوربین اف‌ایکس ۳ با کیج',5:'دوربین اف‌ایکس ۹',6:'دوربین ای‌ایکس ۳',
  7:'دوربین ان‌ایکس ۵',8:'دوربین ۵ دی مارک ۴',9:'دوربین ۵ دی مارک ۳',
  10:'دوربین ۸۰ دی',30:'زوم اچ ۶',31:'زوم اچ ۸',32:'زوم اف ۸',33:'لارک ام ۲',
  42:'ساچلر ایس',58:'کاشت پی‌جی',61:'فورزا ۳۰۰ سی',
  62:'فورزا ۳۰۰ بی',63:'فورزا ۵۰۰ بی',64:'فورزا ۵۰۰ سی',65:'فورزا ۶۰ بی',
  66:'فورزا ۶۰ سی',67:'فورزا ۱۲۰ سی',75:'رونین آر‌اس ۲',76:'رونین آر‌اس ۳',
  77:'رونین آر‌اس ۴',89:'دوربین اف‌ایکس ۳ بدون کیج',90:'دوربین آلفا ۷ اس مارک ۲',
  91:'دوربین ۸۰ دی با لنز کیت',94:'رم ۶۴ اس‌دی',95:'رم ۱۲۸ اس‌دی',
  96:'رم ۱۲۸ میکرو اس‌دی',97:'رم ۸۰ سی‌اف',98:'رم ۱۶۰ سی‌اف',
  100:'رم‌ریدر سی‌اف',101:'رم ۲۵۶ وی ۹۰',102:'رم ۶۴ میکرو اس‌دی',
  109:'فیلتر ان‌دی ۷۷',110:'فیلتر ان‌دی ۸۲',141:'پاوو اسلیم ۱۲۰ سی',
  143:'وسکات ۴۰ در ۵۵ آر‌جی‌بی',149:'نانلایت تیوب ۶۰ ایکس',
  164:'وایرلس تصویر ۴ کی هالی‌لند',167:'وایرلس تصویر ۴ کی وکسیس',
  171:'سوئیچر ۳ کانال اچ‌دی‌ام‌آی',173:'کابل اس‌دی‌آی کوتاه',
  174:'کابل اس‌دی‌آی بلند',175:'کابل اچ‌دی‌ام‌آی کوتاه',
  176:'کابل اچ‌دی‌ام‌آی ۴ کی',177:'کابل اچ‌دی‌ام‌آی بلند',178:'قرقره اس‌دی‌آی'
};

const db = new Database(getDatabasePath());
const rows = db.prepare('SELECT id, name, tag FROM products WHERE deleted_at IS NULL').all();
const changes = rows.map((row) => ({
  ...row,
  nextName: names[row.id] || row.name,
  nextTag: row.tag || tags[row.id] || null
})).filter((row) => row.nextName !== row.name || row.nextTag !== row.tag);
const missing = rows.filter((row) => !row.tag && !tags[row.id]);
const remainingLatin = rows.filter((row) => /[A-Za-z]/.test(names[row.id] || row.name));
if (missing.length || remainingLatin.length) {
  throw new Error(`Unmapped products: ${JSON.stringify({ missing: missing.map((row) => row.id), remainingLatin: remainingLatin.map((row) => row.id) })}`);
}
if (process.argv.includes('--apply')) {
  const backupDir = getBackupDir();
  fs.mkdirSync(backupDir, { recursive: true });
  const backupPath = path.join(backupDir, `tracking-before-product-tags-${new Date().toISOString().replace(/[:.]/g, '-')}.db`);
  db.backup(backupPath).then(() => {
    db.transaction(() => {
      const update = db.prepare('UPDATE products SET name = ?, tag = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ? AND deleted_at IS NULL');
      changes.forEach((row) => update.run(row.nextName, row.nextTag, row.id));
    })();
    console.log(JSON.stringify({ changed: changes.length, backupPath }));
    db.close();
  });
} else {
  console.log(JSON.stringify({ changed: changes.length, tagsAdded: changes.filter((row) => !row.tag).length,
    namesChanged: changes.filter((row) => row.name !== row.nextName).length }, null, 2));
  db.close();
}
