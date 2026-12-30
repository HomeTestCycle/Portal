require('dotenv').config(); // Load .env file for credentials


// #######################################################
// #                    VARIABLES                        #
// #######################################################

const { Storage } = require('megajs'); // Extract only the Storage property
const express = require('express');
const { createServer } = require('node:http');
const { join, resolve } = require('node:path');
const { Server } = require('socket.io');
const session = require('express-session');
const { pipeline } = require('stream');
const { Readable } = require('stream');

const app = express();
const server = createServer(app);
const io = new Server(server);

const fs = require('node:fs')
const path = require('path');
const multer = require('multer');

//const upload = multer({ storage: multer.memoryStorage() });
const upload = multer({ dest: 'Downloads/' });

const PORT = process.env.PORT || 3000;
const HOSTNAME = '0.0.0.0';

let megaStorage = null; // MegaCloud server connection

// #######################################################
// #                    FUNCTIONS                        #
// #######################################################

function formatBytes(bytes) {
  const units = ['B', 'KB', 'MB', 'GB', 'TB'];
  let unitIndex = 0;

  // Keep dividing by 1024 until the number is smaller than 1024
  while (bytes >= 1024 && unitIndex < units.length - 1) {
    bytes = bytes / 1024;
    unitIndex++;
  }

  // Round to 2 decimal places and add the unit label
  return bytes.toFixed(2) + ' ' + units[unitIndex];
}

// Authentication middleware : Required to load any page.
function requireAuth(req, res, next) {
    if (req.session.authenticated && req.session.authenticated) {
        return next();
    }

    return res.redirect('/login');
}

async function startMegaServer() {
  try {
    megaStorage = await new Storage({
      email: 'HomeTestCycle@outlook.com',
        password: 'BlackCoffee0'
    }).ready;
    console.log('Connected to MEGA!');
  } catch (err) {
    console.log('MEGA failed to connect');
  }
}

app.use(express.urlencoded({ extended: true })); // Allow express to read POST
app.set('trust proxy', 1);

// Session configuration
app.use(session({
    secret: process.env.SESSION_SECRET,
    resave: false,
    saveUninitialized: false,
    cookie: {
        httpOnly: true,
        secure: process.env.NODE_ENV === 'production',
        maxAge: 1000 * 60 * 60 * 8 // 8 hours
    }
}));

// Login page
app.get('/Public/stylesLogin.css', (req, res) => {
    res.sendFile(join(__dirname, 'Public', 'stylesLogin.css'));
});

app.get('/login', (req, res) => {
    res.sendFile(join(__dirname, 'login.html'));
});

// Process login : When the user is trying to connect.
app.post('/login', (req, res) => {
    if (req.body.password === process.env.APP_PASSWORD && req.body.username === process.env.APP_USERNAME) {
        req.session.authenticated = true;
        return res.redirect('/');
    }

    // Nothing if password is incorrect
});


app.post('/send', requireAuth, upload.single('doc'), async (req, res) => {
    if (megaStorage) {
        try {
            const fileStream = fs.createReadStream(req.file.path);

            const uploadStream = megaStorage.upload({
                name: req.file.originalname,
                size: req.file.size
            }, fileStream);

            uploadStream.on('progress', stats => {
                io.to(req.body.socketId).emit('uploadProgress', {
                    bytesUploaded: stats.bytesUploaded,
                    bytesTotal: stats.bytesTotal
                });
            });

            await uploadStream.complete;
            res.sendStatus(200);
            fs.unlinkSync(req.file.path);

        } catch (err) {
            console.error('Upload error:', err);
            res.sendStatus(500);
        }
    } else {
        const safeFilename = path.basename(req.file.originalname);
        const destination = path.join('Downloads', safeFilename);

        const total = req.file.size;
        let uploaded = 0;

        const readStream = fs.createReadStream(req.file.path);
        const writeStream = fs.createWriteStream(destination);

        readStream.on('data', chunk => {
            uploaded += chunk.length;

            io.to(req.body.socketId).emit('uploadProgress', {
                bytesUploaded: uploaded,
                bytesTotal: total
            });
        });

        writeStream.on('error', err => {
            console.error(err);
            res.sendStatus(500);
        });

        readStream.on('error', err => {
            console.error(err);
            res.sendStatus(500);
        });

        writeStream.on('finish', () => {
            fs.unlinkSync(req.file.path);
            res.sendStatus(200);
        });

        readStream.pipe(writeStream);
    }
});

// Now, you can load the files that are in the public directory.
app.use(requireAuth,express.static('Public'));

// Html to send when connection on the page.
// (req,res) => is the shorthand for function(req,res).
app.get('/', requireAuth, (req, res) => {
    res.sendFile(join(__dirname, 'index.html'));
});

app.get('/Downloads/:filename', requireAuth, async (req, res) => {
    // path.basename prevents directory traversal attacks (e.g. ../../secret)
    const safeFilename = path.basename(req.params.filename);

    if (megaStorage) {
        const file = megaStorage.find(f => f.name === safeFilename);
        if (!file){
             return res.status(404).send('File not found');
        }

        res.attachment(safeFilename);

        pipeline(file.download(), res, (err) => {
            if (err) {
                console.error('MEGA download error:', err);

            if (!res.headersSent && !res.destroyed) {
                res.status(500).send('Error downloading file');
            }
            } else {
                console.log('Download completed:', safeFilename);
            }
        });
    }

    else{
        const filePath = path.join("Downloads", safeFilename);


        res.download(filePath, (err) => {

            // Download completed successfully
            if (!err) {
                console.log('Download completed:', safeFilename);
                return;
            }

            // User cancelled the download
            if (err.code === 'ECONNABORTED' || res.destroyed) {
                console.log('Download cancelled:', safeFilename);
                return;
            }
            if (err) {
                res.status(404).send('File not found');
            }
        });
    }
});

server.listen(PORT,HOSTNAME, () => {
  console.log('server running at ' + HOSTNAME + ' on port : ' + PORT);
  startMegaServer();

  // Disable the 5-minute request timeout for large uploads
    server.requestTimeout = 0; 
    server.timeout = 0;
});

// On connection function.
io.on('connection', (socket) => {

    socket.on("get-files", async() => {

        const files = [];

        if(megaStorage){
            const megaFiles = megaStorage.root.children.filter(node => !node.directory);
            // 1. If MEGA worked, loop through megaFiles
            for (const file of megaFiles) {
                files.push({
                    name: file.name,
                    type: path.extname(file.name),
                    size: formatBytes(file.size)
                });
            }
        }
        else{
            const folder = './Downloads';
            const fileNames = fs.readdirSync(folder);
        

            for (const name of fileNames) {
                // 1. Get the full path to the file (e.g., "./Downloads/photo.jpg")
                const fullPath = path.join(folder, name);

                // 2. Ask the system for the file's details
                const info = fs.statSync(fullPath);

                info.size = formatBytes(info.size);

                // 3. Get the file extension (e.g., ".jpg")
                let type = path.extname(name);

                // 4. Add the file object to our list
                files.push({
                name: name,
                type: type,
                size: info.size
                });
            }
        }
        socket.emit("list-files", {files}); // Send all the files in the directory.
    });

    socket.on('delete-file', async (fileName) => {
        const safeFilename = path.basename(fileName.name);
        try {
            if(megaStorage){
                const file = megaStorage.find(f => f.name === safeFilename);
                if (!file){
                    return res.status(404).send('File not found');
                }
                await file.delete();
                console.log("File deleted : " + file);
            } else{
                await fs.promises.rm(path.join('Downloads', safeFilename), { force: true });
            }
        } catch (error) {
            console.error('Failed to delete file:', error);
        }
    });
});