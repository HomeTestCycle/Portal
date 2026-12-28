const express = require('express');
const { createServer } = require('node:http');
const { join, resolve } = require('node:path');
const { Server } = require('socket.io');

const app = express();
const server = createServer(app);
const io = new Server(server);

const fs = require('node:fs')
const path = require('path');
const multer = require('multer');
const storage = multer.diskStorage({
  destination: function (req, file, cb) {
    cb(null, './Downloads/'); // Make sure this folder already exists!
  },
  filename: function (req, file, cb) {
    // Use the original file name safely
    cb(null, path.basename(file.originalname));
  }
});

const upload = multer({ storage: storage });

const PORT = process.env.PORT || 3000;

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


app.post('/send', upload.single('doc'), (req, res) => {
  res.sendStatus(200); // Send the a response when the file is uploadedé
});

// Now, you can load the files that are in the public directory.
app.use(express.static('Public'));

// Html to send when connection on the page.
// (req,res) => is the shorthand for function(req,res).
app.get('/', (req, res) => {
    res.sendFile(join(__dirname, 'index.html'));
});

app.get('/Downloads/:filename', (req, res) => {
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

server.listen(PORT, () => {
  console.log('server running at http://localhost:3000');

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
            const safeName = path.basename(fileName);
            await fs.promises.rm(path.join('Downloads', safeName), { force: true });
        } catch (error) {
            console.error('Failed to delete file:', error);
        }
    });
});
