let filesData = []; // Array of { id, name, doc, originalName }
let allTagsMap = new Map(); // Map of tag -> { [fileId]: { node, textNode, value } }
let nextFileId = 1;

// Pagination State
let currentTags = [];
let currentPage = 1;
const PAGE_SIZE = 50;

let targetFileId = null;
let orderedDisplayTags = [];
let draggedFileId = null; // Drag and Drop State
let dropTargetId = null;
let dropIsBottom = false;
let hasUnsavedChanges = false; // Unsaved changes flag

// UI Elements 2026/05/26
const fileUpload = document.getElementById('file-upload');
const fileList = document.getElementById('file-list');
const fileCount = document.getElementById('file-count');
const translationTable = document.getElementById('translation-table');
const tableHeaderRow = document.getElementById('table-header-row');
const tableBody = document.getElementById('table-body');
const emptyState = document.getElementById('empty-state');
const searchInput = document.getElementById('search-input');
const filterDiff = document.getElementById('filter-diff');
const exportAllBtn = document.getElementById('export-btn');
const toast = document.getElementById('toast');
const loadingOverlay = document.getElementById('loading-overlay');
const paginationControls = document.getElementById('pagination-controls');
const prevPageBtn = document.getElementById('prev-page');
const nextPageBtn = document.getElementById('next-page');
const pageInfo = document.getElementById('page-info');
const filterMissingTarget = document.getElementById('filter-missing-target');

// Event Listeners
fileUpload.addEventListener('change', handleFileUpload);
searchInput.addEventListener('input', applyFilters);
filterDiff.addEventListener('change', applyFilters);
filterMissingTarget.addEventListener('change', applyFilters);
exportAllBtn.addEventListener('click', exportAllModified);
prevPageBtn.addEventListener('click', () => { if (currentPage > 1) { currentPage--; renderPage(); }});
nextPageBtn.addEventListener('click', () => { if (currentPage < Math.ceil(currentTags.length / PAGE_SIZE)) { currentPage++; renderPage(); }});

// Core Logic
async function handleFileUpload(e) {
    const files = e.target.files;
    if (!files || files.length === 0) return;

    // 显示加载动画
    loadingOverlay.style.display = 'flex';

    // 延迟以确保UI先渲染加载动画
    setTimeout(async () => {
        try {
            for (let file of files) {
                const text = await file.text();
                const parser = new DOMParser();
                const doc = parser.parseFromString(text, 'text/xml');
                
                // 检查是否有解析错误
                const parseError = doc.querySelector('parsererror');
                if (parseError) {
                    console.error(`Error parsing ${file.name}:`, parseError);
                    showToast(`解析文件 ${file.name} 失败`, true);
                    continue;
                }

                const fileId = `file_${nextFileId++}`;
                filesData.push({
                    id: fileId,
                    name: file.name,
                    doc: doc,
                    originalName: file.name
                });

                extractTagsFromFile(doc, fileId);
            }
            
            if (!targetFileId && filesData.length > 0) {
                targetFileId = filesData[0].id;
            }

            fileUpload.value = ''; // reset
            updateUI();
        } catch (error) {
            console.error("处理文件出错:", error);
            showToast("处理文件时出错", true);
        } finally {
            loadingOverlay.style.display = 'none';
        }
    }, 50);
}

function extractTagsFromFile(doc, fileId) {
    // 查找所有的 <Replace> 和 <Row> 标签
    const entries = doc.querySelectorAll('Replace, Row');
    
    entries.forEach(entry => {
        const tag = entry.getAttribute('Tag');
        if (!tag) return;

        const textNode = entry.querySelector('Text');
        if (!textNode) return;

        if (!allTagsMap.has(tag)) {
            allTagsMap.set(tag, {});
        }

        const tagData = allTagsMap.get(tag);
        tagData[fileId] = {
            node: entry,
            textNode: textNode,
            value: textNode.textContent || ''
        };
    });
}

function updateUI() {
    fileCount.textContent = filesData.length;
    
    if (filesData.length === 0) {
        emptyState.style.display = 'block';
        translationTable.style.display = 'none';
        paginationControls.style.display = 'none';
        exportAllBtn.disabled = true;
    } else {
        emptyState.style.display = 'none';
        translationTable.style.display = 'table';
        paginationControls.style.display = 'flex';
        exportAllBtn.disabled = false;
    }

    renderSidebar();
    renderTableHeader();
    orderedDisplayTags = computeDisplayOrder();
    applyFilters();
}

function renderSidebar() {
    fileList.innerHTML = '';
    filesData.forEach(file => {
        const isTarget = file.id === targetFileId;
        const item = document.createElement('div');
        item.className = 'file-item' + (isTarget ? ' is-target' : '');
        item.draggable = !isTarget; // 只有参考文件可以拖拽
        item.setAttribute('data-id', file.id);

        if (!isTarget) {
            item.addEventListener('dragstart', (e) => {
                draggedFileId = file.id;
                e.dataTransfer.effectAllowed = 'move';
                setTimeout(() => item.style.opacity = '0.5', 0);
            });

            item.addEventListener('dragend', () => {
                item.style.opacity = '1';
                draggedFileId = null;
                document.querySelectorAll('.file-item').forEach(el => {
                    el.classList.remove('drag-over-top', 'drag-over-bottom');
                });
            });
        }

        item.innerHTML = `
            <div class="file-name" title="${file.name}">
                ${isTarget ? '⭐' : '⠿'} ${file.name}
            </div>
            <div class="file-actions">
                ${!isTarget ? `<button class="icon-btn set-target" title="设为主文件" onclick="setTargetFile('${file.id}')">
                    <svg width="16" height="16" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M11.049 2.927c.3-.921 1.603-.921 1.902 0l1.519 4.674a1 1 0 00.95.69h4.915c.969 0 1.371 1.24.588 1.81l-3.976 2.888a1 1 0 00-.363 1.118l1.518 4.674c.3.922-.755 1.688-1.538 1.118l-3.976-2.888a1 1 0 00-1.176 0l-3.976 2.888c-.783.57-1.838-.197-1.538-1.118l1.518-4.674a1 1 0 00-.363-1.118l-3.976-2.888c-.784-.57-.38-1.81.588-1.81h4.914a1 1 0 00.951-.69l1.519-4.674z"></path></svg>
                </button>` : `<div class="icon-btn is-target-icon" title="主文件"><svg width="16" height="16" fill="currentColor" viewBox="0 0 20 20"><path d="M9.049 2.927c.3-.921 1.603-.921 1.902 0l1.07 3.292a1 1 0 00.95.69h3.462c.969 0 1.371 1.24.588 1.81l-2.8 2.034a1 1 0 00-.364 1.118l1.07 3.292c.3.921-.755 1.688-1.54 1.118l-2.8-2.034a1 1 0 00-1.175 0l-2.8 2.034c-.784.57-1.838-.197-1.539-1.118l1.07-3.292a1 1 0 00-.364-1.118L2.98 8.72c-.783-.57-.38-1.81.588-1.81h3.461a1 1 0 00.951-.69l1.07-3.292z"></path></svg></div>`}
                <button class="icon-btn export" title="仅导出此文件" onclick="exportFile('${file.id}')">
                    <svg width="16" height="16" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M4 16v1a3 3 0 003 3h10a3 3 0 003-3v-1m-4-4l-4 4m0 0l-4-4m4 4V4"></path></svg>
                </button>
                <button class="icon-btn delete" title="移除" onclick="removeFile('${file.id}')">
                    <svg width="16" height="16" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16"></path></svg>
                </button>
            </div>
        `;
        fileList.appendChild(item);
    });
}

// 全局容器级拖拽处理（彻底消除死区，完美衔接）
fileList.addEventListener('dragenter', (e) => {
    e.preventDefault();
    if (draggedFileId) {
        e.dataTransfer.dropEffect = 'move';
    }
});

fileList.addEventListener('dragover', (e) => {
    e.preventDefault();
    if (!draggedFileId) return;
    e.dataTransfer.dropEffect = 'move';
    
    const items = Array.from(fileList.querySelectorAll('.file-item'));
    let closestItem = null;
    let closestDist = Infinity;

    // 数学计算离光标最近的边缘（上边缘或下边缘）
    items.forEach(item => {
        if (item.classList.contains('is-target') || item.getAttribute('data-id') === draggedFileId) return;
        
        const rect = item.getBoundingClientRect();
        
        const distTop = Math.abs(e.clientY - rect.top);
        const distBottom = Math.abs(e.clientY - rect.bottom);
        
        if (distTop < closestDist) {
            closestDist = distTop;
            closestItem = item;
            dropIsBottom = false;
        }
        if (distBottom < closestDist) {
            closestDist = distBottom;
            closestItem = item;
            dropIsBottom = true;
        }
    });

    if (closestItem) {
        dropTargetId = closestItem.getAttribute('data-id');
        items.forEach(item => {
            if (item !== closestItem) {
                item.classList.remove('drag-over-top', 'drag-over-bottom');
            }
        });
        
        if (dropIsBottom) {
            closestItem.classList.remove('drag-over-top');
            closestItem.classList.add('drag-over-bottom');
        } else {
            closestItem.classList.remove('drag-over-bottom');
            closestItem.classList.add('drag-over-top');
        }
    }
});

fileList.addEventListener('dragleave', (e) => {
    // 只有当鼠标真正离开 fileList 容器时才清除高亮，防止内部缝隙触发乱跳
    const rect = fileList.getBoundingClientRect();
    if (e.clientX <= rect.left || e.clientX >= rect.right || e.clientY <= rect.top || e.clientY >= rect.bottom) {
        dropTargetId = null;
        fileList.querySelectorAll('.file-item').forEach(item => {
            item.classList.remove('drag-over-top', 'drag-over-bottom');
        });
    }
});

fileList.addEventListener('drop', (e) => {
    e.preventDefault();
    if (!draggedFileId || !dropTargetId) return;
    
    fileList.querySelectorAll('.file-item').forEach(item => item.classList.remove('drag-over-top', 'drag-over-bottom'));
    
    const targetId = dropTargetId;
    const isBottom = dropIsBottom;
    
    dropTargetId = null;
    
    if (draggedFileId === targetId) return;

    const fromIndex = filesData.findIndex(f => f.id === draggedFileId);
    let toIndex = filesData.findIndex(f => f.id === targetId);

    if (isBottom) toIndex += 1;

    if (fromIndex > 0 && toIndex > 0) {
        const [movedItem] = filesData.splice(fromIndex, 1);
        const insertIndex = fromIndex < toIndex ? toIndex - 1 : toIndex;
        filesData.splice(insertIndex, 0, movedItem);
        
        renderSidebar();
        renderTableHeader();
        applyFilters();
    }
});

window.setTargetFile = function(fileId) {
    targetFileId = fileId;
    
    // 将主文件移动到数组的最前面，这样它在表格和侧边栏中都会排在最左边/最上面
    const targetIndex = filesData.findIndex(f => f.id === fileId);
    if (targetIndex > 0) {
        const targetFile = filesData.splice(targetIndex, 1)[0];
        filesData.unshift(targetFile);
    }

    orderedDisplayTags = computeDisplayOrder();
    updateUI();
};

function removeFile(fileId) {
    filesData = filesData.filter(f => f.id !== fileId);
    if (targetFileId === fileId) {
        targetFileId = filesData.length > 0 ? filesData[0].id : null;
    }
    
    // 清除这个文件的标签数据
    for (let [tag, data] of allTagsMap.entries()) {
        if (data[fileId]) {
            delete data[fileId];
        }
        // 如果该标签没有任何文件包含了，则删除该标签
        if (Object.keys(data).length === 0) {
            allTagsMap.delete(tag);
        }
    }
    
    updateUI();
}

function renderTableHeader() {
    // 保持第一列(Tag列)，移除后面的所有列
    while (tableHeaderRow.children.length > 1) {
        tableHeaderRow.removeChild(tableHeaderRow.lastChild);
    }

    filesData.forEach(file => {
        const th = document.createElement('th');
        th.textContent = file.name;
        if (file.id === targetFileId) {
            th.className = 'is-target';
            th.title = "主编辑文件";
        }
        tableHeaderRow.appendChild(th);
    });
}

function computeDisplayOrder() {
    if (!targetFileId) {
        return Array.from(allTagsMap.keys());
    }

    const targetFile = filesData.find(f => f.id === targetFileId);
    if (!targetFile) return Array.from(allTagsMap.keys());

    const orderedTags = [];
    const targetEntries = targetFile.doc.querySelectorAll('Replace, Row');
    targetEntries.forEach(entry => {
        const tag = entry.getAttribute('Tag');
        if (tag && allTagsMap.has(tag)) {
            orderedTags.push(tag);
        }
    });

    const seenTags = new Set(orderedTags);

    filesData.forEach(file => {
        if (file.id === targetFileId) return;
        const refEntries = file.doc.querySelectorAll('Replace, Row');
        let insertIndex = 0;

        refEntries.forEach(entry => {
            const tag = entry.getAttribute('Tag');
            if (!tag) return;
            
            if (seenTags.has(tag)) {
                insertIndex = orderedTags.indexOf(tag) + 1;
            } else {
                if (allTagsMap.has(tag)) {
                    orderedTags.splice(insertIndex, 0, tag);
                    seenTags.add(tag);
                    insertIndex++;
                }
            }
        });
    });

    for (let tag of allTagsMap.keys()) {
        if (!seenTags.has(tag)) {
            orderedTags.push(tag);
        }
    }

    return orderedTags;
}

function applyFilters(preservePage = false) {
    const searchQuery = searchInput.value.toLowerCase();
    const showDiffOnly = filterDiff.checked;
    const showMissingTarget = filterMissingTarget.checked;
    const savedPage = currentPage;
    currentTags = [];

    if (orderedDisplayTags.length === 0) {
        orderedDisplayTags = computeDisplayOrder();
    }

    for (let tag of orderedDisplayTags) {
        const filesDict = allTagsMap.get(tag);
        if (!filesDict) continue;

        if (showMissingTarget && targetFileId && filesDict[targetFileId]) {
            continue; // Skip if target has it
        }

        let matchSearch = tag.toLowerCase().includes(searchQuery);
        let hasDiff = false;
        
        let firstVal = null;
        let isFirst = true;
        let missingInSome = false;
        
        for (let file of filesData) {
            const entry = filesDict[file.id];
            if (entry) {
                if (!matchSearch && entry.value.toLowerCase().includes(searchQuery)) {
                    matchSearch = true;
                }
                
                if (isFirst) {
                    firstVal = entry.value;
                    isFirst = false;
                } else if (entry.value !== firstVal) {
                    hasDiff = true;
                }
            } else {
                missingInSome = true;
                hasDiff = true;
            }
        }

        if (!matchSearch) continue;
        if (showDiffOnly && !hasDiff && !missingInSome) continue;
        
        currentTags.push({ tag, filesDict, missingInSome });
    }
    
    const totalPages = Math.ceil(currentTags.length / PAGE_SIZE) || 1;
    if (preservePage && savedPage <= totalPages) {
        currentPage = savedPage;
    } else {
        currentPage = 1;
    }
    renderPage();
}

function updatePaginationInfo() {
    const totalPages = Math.ceil(currentTags.length / PAGE_SIZE) || 1;
    pageInfo.textContent = `第 ${currentPage} 页 / 共 ${totalPages} 页 (${currentTags.length} 个词条)`;
    prevPageBtn.disabled = currentPage === 1;
    nextPageBtn.disabled = currentPage === totalPages;
}

function renderPage() {
    tableBody.innerHTML = '';
    
    if (currentTags.length === 0) {
        updatePaginationInfo();
        return;
    }

    const fragment = document.createDocumentFragment();
    const startIdx = (currentPage - 1) * PAGE_SIZE;
    const endIdx = Math.min(startIdx + PAGE_SIZE, currentTags.length);

    for (let i = startIdx; i < endIdx; i++) {
        const { tag, filesDict, missingInSome } = currentTags[i];
        const tr = document.createElement('tr');
        
        const tdTag = document.createElement('td');
        tdTag.innerHTML = `<div class="tag-name">${tag}</div>`;
        if (missingInSome) {
            tdTag.innerHTML += `<div class="tag-missing">部分文件缺失</div>`;
        }
        tr.appendChild(tdTag);

        filesData.forEach(file => {
            const td = document.createElement('td');
            const isTarget = file.id === targetFileId;
            if (isTarget) td.className = 'is-target-col';

            const entry = filesDict[file.id];
            
            if (entry) {
                const textarea = document.createElement('textarea');
                textarea.className = 'text-editor';
                textarea.value = entry.value;
                
                if (!isTarget && targetFileId) {
                    textarea.readOnly = true;
                } else {
                    textarea.addEventListener('input', function() {
                        syncRowHeight(tr);
                        this.classList.add('modified');
                        entry.textNode.textContent = this.value;
                        entry.value = this.value;
                        hasUnsavedChanges = true;
                    });
                }

                textarea.addEventListener('focus', function() {
                    autoCollapseRows(tr);
                    syncRowHeight(tr);
                });
                td.appendChild(textarea);

                if (!isTarget && targetFileId) {
                    const actionRow = document.createElement('div');
                    actionRow.className = 'action-row';
                    const copyBtn = document.createElement('button');
                    copyBtn.className = 'copy-btn';
                    copyBtn.innerHTML = '➡️ 采纳';
                    copyBtn.title = '采纳此翻译并覆盖主文件';
                    copyBtn.onclick = () => quickCopy(tag, file.id);
                    actionRow.appendChild(copyBtn);
                    td.appendChild(actionRow);
                }
            } else {
                if (isTarget) {
                    td.innerHTML = `
                        <div style="color:var(--text-muted); font-size:0.8rem; font-style:italic; margin-bottom:8px;">主文件缺失</div>
                        <button class="fill-btn" onclick="fillMissingTag('${tag}')">➕ 补全此词条</button>
                    `;
                } else {
                    td.innerHTML = '<span style="color:var(--text-muted); font-size:0.8rem; font-style:italic;">该文件中无此词条</span>';
                }
            }
            tr.appendChild(td);
        });

        fragment.appendChild(tr);
    }
    
    tableBody.appendChild(fragment);
    updatePaginationInfo();
}

// 自动收缩其他行
function autoCollapseRows(exceptTr) {
    const allTextareas = document.querySelectorAll('.text-editor');
    allTextareas.forEach(ta => {
        const tr = ta.closest('tr');
        if (tr !== exceptTr) {
            ta.style.height = ''; // 重置为默认高度
        }
    });
}

// 同步同一行内所有文本框的高度
function syncRowHeight(tr) {
    const textareas = tr.querySelectorAll('textarea');
    if (textareas.length === 0) return;

    // 先重置为 auto 才能获取到准确的 scrollHeight
    textareas.forEach(ta => ta.style.height = 'auto');

    let maxHeight = 70; // 对应 CSS 中的 min-height
    textareas.forEach(ta => {
        if (ta.scrollHeight > maxHeight) {
            maxHeight = ta.scrollHeight;
        }
    });

    // 统一设置最大高度
    textareas.forEach(ta => ta.style.height = maxHeight + 'px');
}

// 导出单独一个文件
function exportFile(fileId) {
    const file = filesData.find(f => f.id === fileId);
    if (!file) return;
    triggerDownload(file.doc, file.originalName);
}

// 导出所有修改（所有加载的文件）
function exportAllModified() {
    filesData.forEach(file => {
        triggerDownload(file.doc, file.originalName);
    });
    showToast('导出已触发');
}

window.quickCopy = function(tag, refFileId) {
    if (!targetFileId) return;
    const tagData = allTagsMap.get(tag);
    if (!tagData) return;

    const refText = tagData[refFileId].value;

    if (!tagData[targetFileId]) {
        fillMissingTag(tag, refText);
    } else {
        const targetEntry = tagData[targetFileId];
        targetEntry.textNode.textContent = refText;
        targetEntry.value = refText;
        hasUnsavedChanges = true;
        applyFilters(true); // 保持当前页
    }
    showToast('已采纳翻译');
};

window.fillMissingTag = function(tag, textValue = null) {
    if (!targetFileId) return;
    const targetFile = filesData.find(f => f.id === targetFileId);
    if (!targetFile) return;

    const tagData = allTagsMap.get(tag);
    if (!tagData || tagData[targetFileId]) return;

    let refFileId = null;
    let refNode = null;
    for (const [fid, entry] of Object.entries(tagData)) {
        if (entry.node) {
            refFileId = fid;
            refNode = entry.node;
            break;
        }
    }
    if (!refNode) return;

    let insertBeforeNode = null;
    let parentNode = null;
    let prev = refNode.previousElementSibling;
    let next = refNode.nextElementSibling;
    let found = false;

    // 扩大搜索范围到上下各 500 个相邻词条
    for(let i = 0; i < 500; i++) {
        if (prev) {
            let pTag = prev.getAttribute('Tag');
            if (pTag && allTagsMap.get(pTag) && allTagsMap.get(pTag)[targetFileId]) {
                const targetSibling = allTagsMap.get(pTag)[targetFileId].node;
                parentNode = targetSibling.parentNode;
                insertBeforeNode = targetSibling.nextSibling;
                found = true;
                break;
            }
            prev = prev.previousElementSibling;
        }
        if (next) {
            let nTag = next.getAttribute('Tag');
            if (nTag && allTagsMap.get(nTag) && allTagsMap.get(nTag)[targetFileId]) {
                const targetSibling = allTagsMap.get(nTag)[targetFileId].node;
                parentNode = targetSibling.parentNode;
                insertBeforeNode = targetSibling;
                found = true;
                break;
            }
            next = next.nextElementSibling;
        }
    }

    if (!found) {
        parentNode = targetFile.doc.querySelector('LocalizedText');
    }

    if (!parentNode) {
        showToast('找不到主文件的 LocalizedText 节点', true);
        return;
    }

    const newNode = targetFile.doc.createElement(refNode.tagName);
    newNode.setAttribute('Tag', tag);
    
    let langAttr = 'zh_Hans_CN';
    const firstTargetNode = targetFile.doc.querySelector('Replace, Row');
    if (firstTargetNode && firstTargetNode.getAttribute('Language')) {
        langAttr = firstTargetNode.getAttribute('Language');
    }
    newNode.setAttribute('Language', langAttr);

    // 构建三行格式：
    // <Replace Tag="..." Language="...">
    //     <Text>...</Text>
    // </Replace>
    const innerIndent = targetFile.doc.createTextNode('\n\t\t\t');
    const newTextNode = targetFile.doc.createElement('Text');
    const initialText = textValue !== null ? textValue : tagData[refFileId].value;
    newTextNode.textContent = initialText;
    const closingIndent = targetFile.doc.createTextNode('\n\t\t');

    newNode.appendChild(innerIndent);
    newNode.appendChild(newTextNode);
    newNode.appendChild(closingIndent);

    const whitespace1 = targetFile.doc.createTextNode('\n\t\t');
    
    if (insertBeforeNode) {
        parentNode.insertBefore(newNode, insertBeforeNode);
        parentNode.insertBefore(whitespace1, newNode);
    } else {
        parentNode.appendChild(whitespace1);
        parentNode.appendChild(newNode);
    }
    
    tagData[targetFileId] = {
        node: newNode,
        textNode: newTextNode,
        value: initialText
    };

    // 重新计算显示排序，确保依然按正确逻辑展示
    orderedDisplayTags = computeDisplayOrder();

    hasUnsavedChanges = true;
    showToast(`成功补全词条: ${tag}`);
    applyFilters(true); // 保持当前页
};

// 全局格式化 XML 文档，确保所有的 Replace 和 Row 都保持三行缩进格式
function formatXmlDoc(xmlDoc) {
    const nodes = xmlDoc.querySelectorAll('Replace, Row');
    nodes.forEach(node => {
        const textNode = node.querySelector('Text');
        if (textNode) {
            // 移除当前节点内部纯粹的空白文本节点（防止缩进叠加）
            const childNodes = Array.from(node.childNodes);
            childNodes.forEach(child => {
                if (child.nodeType === Node.TEXT_NODE && child.textContent.trim() === '') {
                    node.removeChild(child);
                }
            });
            
            // 插入标准的三行缩进
            const innerIndent = xmlDoc.createTextNode('\n\t\t\t');
            const closingIndent = xmlDoc.createTextNode('\n\t\t');
            
            node.insertBefore(innerIndent, textNode);
            
            if (textNode.nextSibling) {
                node.insertBefore(closingIndent, textNode.nextSibling);
            } else {
                node.appendChild(closingIndent);
            }
        }
    });
}

function triggerDownload(xmlDoc, filename) {
    // 导出前执行一次全局格式化修复
    formatXmlDoc(xmlDoc);

    const serializer = new XMLSerializer();
    let xmlString = serializer.serializeToString(xmlDoc);
    
    // 确保包含 XML 声明
    if (!xmlString.startsWith('<?xml')) {
        xmlString = '<?xml version="1.0" encoding="utf-8"?>\\n' + xmlString;
    }
    
    // 创建下载
    const blob = new Blob([xmlString], { type: 'text/xml' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    // 在原文件名后加上 _modified
    const newFilename = filename.replace('.xml', '_modified.xml');
    a.download = newFilename;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
    
    showToast(`成功导出: ${newFilename}`);
    hasUnsavedChanges = false;
}

// 防丢提示
window.addEventListener('beforeunload', (e) => {
    if (hasUnsavedChanges) {
        e.preventDefault();
        e.returnValue = ''; // Required for modern browsers to show the prompt
    }
});
function showToast(message, isError = false) {
    toast.textContent = message;
    toast.style.backgroundColor = isError ? 'var(--danger)' : 'var(--success)';
    toast.classList.add('show');
    
    setTimeout(() => {
        toast.classList.remove('show');
    }, 3000);
}
