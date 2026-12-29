const express = require('express');
const { createServer } = require('node:http');
const { join, resolve } = require('node:path');
const { Server } = require('socket.io');
const session = require('express-session');

const app = express();
const server = createServer(app);
const io = new Server(server);

const fs = require('node:fs')
const path = require('path');
const multer = require('multer');
const storage = multer.diskStorage({
  destination: function (req, file, cb) {
    cb(null, 'Downloads/'); // Make sure this folder already exists!
  },
  filename: function (req, file, cb) {
    // Use the original file name safely
    cb(null, path.basename(file.originalname));
  }
});

const upload = multer({ storage: storage });

const PORT = process.env.PORT || 3000;
const HOSTNAME = process.env.HOSTNAME || '0.0.0.0';

require('dotenv').config(); // Load .env file for credentials
app.use(express.urlencoded({ extended: true }));
app.get('/health', (req, res) => {
    res.status(200).send('SERVER IS WORKING');
});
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

// Authentication middleware
function requireAuth(req, res, next) {
    if (req.session.authenticated && req.session.authenticated) {
        return next();
    }

    return res.redirect('/login');
}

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

// Process login
app.post('/login', (req, res) => {
    if (req.body.password === process.env.APP_PASSWORD && req.body.username === process.env.APP_USERNAME) {
        req.session.authenticated = true;
        return res.redirect('/');
    }

    // Nothing if password is incorrect
});


app.post('/send', requireAuth, upload.single('doc'), (req, res) => {
  res.sendStatus(200); // Send the a response when the file is uploaded
});

// Now, you can load the files that are in the public directory.
app.use(requireAuth,express.static('Public'));

// Html to send when connection on the page.
// (req,res) => is the shorthand for function(req,res).
app.get('/', requireAuth, (req, res) => {
    res.sendFile(join(__dirname, 'index.html'));
});

app.get('/Downloads/:filename', requireAuth, (req, res) => {
    // path.basename prevents directory traversal attacks (e.g. ../../secret)
    const safeFilename = path.basename(req.params.filename);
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
});

server.listen(PORT,HOSTNAME, () => {
  console.log('server running at ' + HOSTNAME + ' on port : ' + PORT);

  // Disable the 5-minute request timeout for large uploads
    server.requestTimeout = 0; 
    server.timeout = 0;
});

// On connection function.
io.on('connection', (socket) => {

    socket.on("get-files", () => {

        const folder = './Downloads';
        const fileNames = fs.readdirSync(folder);
        const files = [];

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
        socket.emit("list-files", {files}); // Send all the files in the directory.
    });

    socket.on('delete-file', async (fileName) => {
        try {
            // path.basename prevents path traversal attacks (e.g., "../../server.js")
            const safeName = path.basename(fileName.name);
            await fs.promises.rm(path.join('Downloads', safeName), { force: true });
        } catch (error) {
            console.error('Failed to delete file:', error);
        }
    });
});
