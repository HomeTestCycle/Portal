const mainContainer = document.getElementById("mainContainer");
const buttonContainer = document.getElementById("ButtonContainer");
const uploadButton = document.getElementById("Upload");
const downloadButton = document.getElementById("Download");

const socket = io();

// Create top title menu
function topTitles(className, titles, width, targetContainer){

    titlesContainer = document.createElement("div");
    titlesContainer.classList.add(className);

    const ul = document.createElement("ul");

    var i = 0;

    titles.forEach((title) => {
        const li = document.createElement("li");
        li.textContent = title;
        li.style.width = width[i];
        ul.appendChild(li);

        i++;
    });

    titlesContainer.appendChild(ul);

    if (targetContainer) {
        targetContainer.appendChild(titlesContainer);
    }
}

// 1. Create the form and set its attributes
const form = document.createElement('form');
form.action = '/send';
form.method = 'post';
form.enctype = 'multipart/form-data';

// 2. Create the file input
const fileInput = document.createElement('input');
fileInput.type = 'file';
fileInput.name = 'doc';
fileInput.required = true;

// 3. Create the submit button
const submitButton = document.createElement('button');
submitButton.type = 'submit';
submitButton.textContent = 'Send';

const upload_infos = document.getElementsByClassName("upload-infos")[0];
const upload_statusMessage = upload_infos.getElementsByTagName("span")[0];
const upload_speed = document.getElementsByClassName("upload-speed")[0].getElementsByTagName("span")[0];


// Put the input and button inside the form, then add the form to the page
form.append(fileInput, submitButton);

form.addEventListener('submit', async function(event) {
    event.preventDefault(); // Stops the page reload/redirect

    var percentage;
    var bytesLoaded = 0;

    const formData = new FormData(form); // Automatically grabs the file input
    submitButton.disabled = true;
    upload_infos.style.display = "flex";

    const xhr = new XMLHttpRequest();
    xhr.open(form.method, form.action);

    // Track upload progress
    xhr.upload.addEventListener('progress', function(event) {
        if (event.lengthComputable) {
            percentage = Math.round(
                (event.loaded / event.total) * 100
            );

            // Track upload speed
            upload_speed.textContent = ((event.loaded - bytesLoaded)/1024e2).toFixed(2) + " MB/s"
            bytesLoaded = event.loaded;

            upload_statusMessage.textContent = `Uploading... ${percentage}%`;
            upload_infos.style.setProperty("--before-width", percentage + "%");
        }
    });

    xhr.addEventListener('load', function() {
        if (xhr.status >= 200 && xhr.status < 300) {
            upload_statusMessage.textContent = 'File uploaded!';
            form.reset();
        } else {
            upload_statusMessage.textContent = 'Upload failed.';
        }

        submitButton.disabled = false;
    });

    xhr.addEventListener('error', function() {
        upload_statusMessage.textContent = 'Network error during upload.';
        submitButton.disabled = false;
    });

    xhr.addEventListener('abort', function() {
        upload_statusMessage.textContent = 'Upload cancelled.';
        submitButton.disabled = false;
    });

    xhr.send(formData);
});

downloadButton.addEventListener("click", function(e){

    form?.remove();

    socket.emit('get-files');

});

uploadButton.addEventListener("click", function(event){
    mainContainer.appendChild(form);

     if (typeof listContainer !== "undefined"){
                listContainer.remove();
                document.getElementsByClassName("top-menu")[0].remove();
     }
});

socket.on('list-files', (data) =>{
    if (typeof listContainer !== "undefined"){
        listContainer.remove();
        document.getElementsByClassName("top-menu")[0]?.remove();
    }

    topTitles("top-menu", ["Files", "Type", "Size", " "],["75%","10%","10%","5%"], mainContainer);

    listContainer = document.createElement("div");
    listContainer.classList.add("filesList");

    listContainer.appendChild(document.createElement("ul"));
    mainContainer.appendChild(listContainer);

    data.files.forEach((file) => {
        
        const li = document.createElement("li");
        const link = document.createElement('a');

        for (const [key, value] of Object.entries(file)) {
            
            if(key == "name"){
                link.href = `/Downloads/${encodeURIComponent(value)}`;
                link.textContent = file.name;
                li.appendChild(link);
            }
            else{
               const span = document.createElement("span"); 
               span.textContent = value;
               li.appendChild(span);
            }

        }

        const deleteBtn = document.createElement("button");
        
        deleteBtn.textContent = "x";
        deleteBtn.classList.add("deleteBtn");

        deleteBtn.addEventListener("click", function(e){

            socket.emit('delete-file', file);
            li.remove();

        });

        li.appendChild(deleteBtn);
        listContainer.appendChild(li);
    });

});
