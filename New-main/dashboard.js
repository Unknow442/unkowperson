document.addEventListener('DOMContentLoaded', function() {
    let unsubscribeStoreListener = null;
    let storeID = '';
    let storecode = '';
    const DEBUG_MODE = true; // Set to false in production

    // Check authentication state
    auth.onAuthStateChanged(async (user) => {
        if (!user) {
            window.location.href = 'index.html';
            return;
        }

        const storeId = user.email.split('@')[0];
        const final_storeID = "K" + storeId;
        sessionStorage.setItem('final_storeID', final_storeID);
        storecode = final_storeID;

        // Set initial loading state
        updateStoreStatus('loading');

        try {
            // Get initial store data
            const storeDoc = await db.collection('stores').doc(storeId).get();
            
            if (!storeDoc.exists) {
                console.error('Store data not found!');
                updateStoreStatus('error');
                return;
            }

            const storeData = storeDoc.data();
            storeID = storeData.champsId;
            
            updateStoreUI(storeData, final_storeID);
            
            // Update status based on store data
            if (!storeData.status) {
                console.warn('Status field missing in store document');
                updateStoreStatus('inactive');
                disableStoreFunctions();
            } else {
                updateStoreStatus(storeData.status);
                if (storeData.status.toLowerCase() === 'active') {
                    enableStoreFunctions();
                } else {
                    disableStoreFunctions();
                }
            }

            // Setup file input after we have store data
            document.getElementById('fileInput').addEventListener('change', function(event) {
                handleFileUpload(event, storecode, storeID);
            });

            // Set up real-time listener for store updates
            unsubscribeStoreListener = db.collection('stores').doc(storeId)
                .onSnapshot((doc) => {
                    if (doc.exists) {
                        const updatedData = doc.data();
                        if (DEBUG_MODE) console.log('Store update received:', updatedData);
                        
                        updateStoreUI(updatedData, final_storeID);
                        
                        if (updatedData.status) {
                            updateStoreStatus(updatedData.status);
                            
                            if (updatedData.status.toLowerCase() === 'active') {
                                enableStoreFunctions();
                            } else {
                                disableStoreFunctions();
                            }
                        } else {
                            updateStoreStatus('inactive');
                            disableStoreFunctions();
                        }
                    }
                }, (error) => {
                    console.error("Error listening to store updates:", error);
                    updateStoreStatus('error');
                });

        } catch (error) {
            console.error("Error loading store data:", error);
            updateStoreStatus('error');
        }
    });

    // File upload handler with storecode/storeID parameters
    function handleFileUpload(event, storecode, storeID) {
        const file = event.target.files[0];
        if (!file) return;

        if (DEBUG_MODE) {
            console.log("File selected:", file.name);
            console.log("Storecode:", storecode);
            console.log("Store ID:", storeID);
        }

        const reader = new FileReader();
        
        reader.onload = function(e) {
            try {
                const data = new Uint8Array(e.target.result);
                const workbook = XLSX.read(data, { type: 'array' });
                const sheetName = workbook.SheetNames[0];
                const worksheet = workbook.Sheets[sheetName];
                
                // Convert to JSON using header row
                const sheetData = XLSX.utils.sheet_to_json(worksheet);
                
                const tableBody = document.querySelector('#linkTable tbody');
                tableBody.innerHTML = '';
                
                if (DEBUG_MODE) {
                    console.log("Excel headers:", Object.keys(sheetData[0] || {}));
                    console.log("First row:", sheetData[0]);
                }

                // Process all rows
                sheetData.forEach(row => {
                    const link = generateSurveyLink(row, storecode, storeID);
                    
                    if (link) {
                        const newRow = document.createElement('tr');
                        newRow.innerHTML = `
                            <td>${row['Receipt No.'] || ''}</td>
                            <td>${row['Sales Type'] || ''}</td>
                            <td>
                                <button class="copy-button" 
                                        data-link="${encodeURIComponent(link)}"
                                        onclick="handleCopyClick(this)">
                                    Copy
                                </button>
                            </td>
                            <!-- Hidden columns -->
                            <td style="display: none;">${getSurveyModel(link)}</td>
                            <td style="display: none;" class="generated-link">${link}</td>
                        `;
                        tableBody.appendChild(newRow);
                    } else if (DEBUG_MODE) {
                        console.log("Skipped row:", row);
                    }
                });
                
                if (DEBUG_MODE) console.log(`Processed ${sheetData.length} rows`);
                
            } catch (error) {
                console.error("Error processing Excel file:", error);
                alert("Error processing Excel file: " + error.message);
            }
        };
        
        reader.onerror = function() {
            console.error("FileReader error:", reader.error);
            alert("Error reading file: " + reader.error.message);
        };
        
        reader.readAsArrayBuffer(file);
    }

    // Helper to determine survey model from link
    function getSurveyModel(link) {
        if (link.includes('SM=6.0')) return '6.0';
        if (link.includes('SM=4.0')) return '4.0';
        if (link.includes('SM=3.0')) return '3.0';
        return 'Unknown';
    }

    function generateSurveyLink(row, storecode, storeID) {
        const receiptNo = String(row['Receipt No.'] || '');
        const salesType = String(row['Sales Type'] || '').toUpperCase();

        if (DEBUG_MODE) console.log("Processing row:", { receiptNo, salesType, storecode });
        
        let surveyModel = '';
        let orderID = '';
        let numericOT = '';

        // Case 1: Numeric receipt numbers
        if (/^\d+$/.test(receiptNo)) {
            if (salesType === 'TAKEAWAY') {
                surveyModel = '6.0';
                orderID = receiptNo;
                numericOT = '2';
            } else if (salesType === 'DINE-IN') {
                surveyModel = '6.0';
                orderID = receiptNo;
                numericOT = '1';
            }
        }
        // Case 2: Storecode-prefixed receipts
        else if (receiptNo.startsWith(storecode)) {
            if (salesType === 'TAKEAWAY') {
                surveyModel = '4.0';
                orderID = receiptNo.slice(-4); // Last 4 digits
                numericOT = '2';
            } else if (salesType === 'DINE-IN') {
                surveyModel = '4.0';
                orderID = receiptNo.slice(-4); // Last 4 digits
                numericOT = '1';
            } else if (salesType === 'DELIVERY') {
                surveyModel = '3.0';
                orderID = receiptNo;
                numericOT = '3';
            }
        }

        // If no pattern matched, skip
        if (!surveyModel) {
            if (DEBUG_MODE) console.warn("No matching pattern for:", receiptNo, salesType);
            return null;
        }

        // Handle date/time - fallback to current time if missing
        const date = row['Date'] ? convertExcelDate(row['Date']) : new Date().toISOString().split('T')[0];
        const time = row['Time'] ? convertExcelTime(row['Time']) : new Date().toTimeString().split(' ')[0];
        const isoDateTime = `${date}T${time}Z`;

        // Handle phone number - default to empty
        const phoneNumber = row['Sell-to Contact No.'] ? `91${String(row['Sell-to Contact No.'])}` : '';

        const data = {
            "S": storeID,
            "OI": orderID,
            "D": date,
            "TM": time,
            "DTM": isoDateTime,
            "TI": orderID,
            "OT": numericOT,
            "SM": surveyModel,
            "PH": phoneNumber
        };

        const encodedData = btoa(JSON.stringify(data));
        return `https://customer.kfc-listens.com/jfe/form/SV_8bHC0noyvM3jPWC?Q_EED=${encodedData}`;
    }

    function convertExcelDate(serial) {
        try {
            // Handle both Excel serial dates and JS dates
            if (serial instanceof Date) {
                return serial.toISOString().split('T')[0];
            }
            
            // Handle string dates
            if (typeof serial === 'string') {
                return serial.split(' ')[0]; // Take date part if space separated
            }
            
            // Handle Excel serial numbers
            const date = new Date((serial - 25569) * 86400 * 1000);
            return date.toISOString().split('T')[0];
        } catch (e) {
            console.warn("Date conversion error:", e);
            return new Date().toISOString().split('T')[0];
        }
    }

    function convertExcelTime(serial) {
        try {
            // Handle string times
            if (typeof serial === 'string') {
                return serial.split(' ')[0]; // Take time part if space separated
            }
            
            // Handle Excel serial times
            const totalMilliseconds = Math.round(serial * 24 * 60 * 60 * 1000);
            const hours = Math.floor(totalMilliseconds / (60 * 60 * 1000)).toString().padStart(2, '0');
            const minutes = Math.floor((totalMilliseconds % (60 * 60 * 1000)) / (60 * 1000)).toString().padStart(2, '0');
            return `${hours}:${minutes}:00`; // Seconds not needed
        } catch (e) {
            console.warn("Time conversion error:", e);
            return "12:00:00";
        }
    }

    function updateStoreUI(storeData, final_storeID) {
        const elements = {
            'storeNameDisplay': storeData.name || 'N/A',
            'storeIdDisplay': final_storeID,
            'champsIdDisplay': storeData.champsId || 'N/A',
            'managerNameDisplay': storeData.manager || 'N/A',
            'phoneDisplay': storeData.phone || 'N/A',
            'feedbackLinksCount': storeData.feedbackLinks || 0,
            'totalResponses': storeData.totalResponses || 0
        };

        for (const [id, value] of Object.entries(elements)) {
            const element = document.getElementById(id);
            if (element) element.textContent = value;
        }
    }

    function updateStoreStatus(status) {
        const statusElement = document.getElementById('storeStatusDisplay');
        if (!statusElement) {
            console.error('Status element not found!');
            return;
        }
        
        // Normalize the status
        const normalizedStatus = String(status || 'inactive').trim().toLowerCase();
        
        // Clear all classes and set new one
        statusElement.className = 'store-status';
        statusElement.classList.add(normalizedStatus);
        statusElement.textContent = normalizedStatus.charAt(0).toUpperCase() + normalizedStatus.slice(1);
        
        if (DEBUG_MODE) console.log('Status updated to:', normalizedStatus);
    }

    function disableStoreFunctions() {
        if (DEBUG_MODE) console.log('Disabling store functions');
        
        // Hide the link generator section
        const linkGeneratorSection = document.getElementById('linkGeneratorSection');
        if (linkGeneratorSection) {
            linkGeneratorSection.style.display = 'none';
        }
        
        // Show the inactive warning
        const inactiveWarning = document.getElementById('inactiveWarning');
        if (inactiveWarning) {
            inactiveWarning.style.display = 'flex';
        }
        
        // Disable any remaining interactive elements
        const elementsToDisable = [
            document.getElementById('fileInput'),
            document.querySelector('.copy-all-button'),
            document.getElementById('createLinkBtn')
        ];
        
        elementsToDisable.forEach(el => {
            if (el) el.disabled = true;
        });
    }

    function enableStoreFunctions() {
        if (DEBUG_MODE) console.log('Enabling store functions');
        
        // Show the link generator section
        const linkGeneratorSection = document.getElementById('linkGeneratorSection');
        if (linkGeneratorSection) {
            linkGeneratorSection.style.display = 'block';
        }
        
        // Hide the inactive warning
        const inactiveWarning = document.getElementById('inactiveWarning');
        if (inactiveWarning) {
            inactiveWarning.style.display = 'none';
        }
        
        // Enable interactive elements
        const elementsToEnable = [
            document.getElementById('fileInput'),
            document.querySelector('.copy-all-button'),
            document.getElementById('createLinkBtn')
        ];
        
        elementsToEnable.forEach(el => {
            if (el) el.disabled = false;
        });
    }

    // Logout functionality
   // Logout functionality
document.getElementById('logoutBtn').addEventListener('click', function() {
    if (unsubscribeStoreListener) {
        unsubscribeStoreListener(); // stops the Firestore listener if active
    }
   
    auth.signOut().then(() => {
        sessionStorage.removeItem('final_storeID'); // clear session info
        window.location.href = 'index.html'; // redirect to login page
    }).catch(error => {
        console.error("Logout error:", error);
    });
});


    // Create new feedback link
    document.getElementById('createLinkBtn').addEventListener('click', async function() {
        try {
            const user = auth.currentUser;
            if (!user) throw new Error('Not authenticated');
            
            const storeId = user.email.split('@')[0];
            const storeDoc = await db.collection('stores').doc(storeId).get();
            const storeData = storeDoc.data();
            
            if (!storeData.status || storeData.status.toLowerCase() !== 'active') {
                throw new Error('Store is inactive. Cannot create feedback links.');
            }
            
            const linkId = generateLinkId();
            
            await db.collection('feedbackLinks').doc(linkId).set({
                storeId: storeId,
                createdAt: firebase.firestore.FieldValue.serverTimestamp(),
                isActive: true,
                responseCount: 0
            });
            
            await db.collection('stores').doc(storeId).update({
                feedbackLinks: firebase.firestore.FieldValue.increment(1)
            });
            
            const feedbackLink = `${window.location.origin}/feedback.html?lid=${linkId}`;
            alert(`New feedback link created!\n\n${feedbackLink}\n\nCopy this link to share with customers.`);
            
            window.location.reload();
            
        } catch (error) {
            console.error("Error creating feedback link:", error);
            alert("Failed to create feedback link: " + error.message);
        }
    });

    // View responses button
    document.getElementById('viewResponsesBtn').addEventListener('click', function() {
        alert('Responses viewing functionality will be implemented in the next phase');
    });

    // Survey generator button
    document.getElementById('surveyGeneratorBtn').addEventListener('click', function() {
        window.location.href = 'survey-generator.html';
    });

    // Helper function to generate link IDs
    function generateLinkId() {
        return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, function(c) {
            const r = Math.random() * 16 | 0, v = c == 'x' ? r : (r & 0x3 | 0x8);
            return v.toString(16);
        });
    }
});

// Copy button handler
function handleCopyClick(button) {
    const link = decodeURIComponent(button.getAttribute('data-link'));

    navigator.clipboard.writeText(link).then(() => {
        // Change button appearance
        button.innerHTML = 'Copied!';
        button.style.backgroundColor = '#dc3545';
        button.style.color = 'white';
        button.disabled = true;

        // Revert after 3 seconds
        setTimeout(() => {
            button.innerHTML = 'Copy';
            button.style.backgroundColor = '#28a745';
            button.style.color = 'white';
            button.disabled = false;
        }, 3000);
    }).catch(err => {
        console.error('Copy failed:', err);
        button.innerHTML = 'Error!';
        button.style.backgroundColor = '#ffc107';
    });
}

// All links copy
function copyLinks() {
    const links = Array.from(document.querySelectorAll('.generated-link'))
                     .map(cell => cell.textContent)
                     .join('\n');
    navigator.clipboard.writeText(links).then(() => {
        alert('All links copied to clipboard!');
    }).catch(err => {
        console.error('Copy failed:', err);
        alert('Failed to copy links: ' + err.message);
    });
}

// Security restrictions
document.addEventListener('keydown', function(e) {
    if (e.key === 'F12' || 
        (e.ctrlKey && e.shiftKey && ['I', 'J', 'C'].includes(e.key))) {
        e.preventDefault();
        e.stopPropagation();
        return false;
    }
});