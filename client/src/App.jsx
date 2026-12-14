import { useState, useEffect, useRef } from "react";
import { io } from "socket.io-client";
import { useEditor, EditorContent } from "@tiptap/react";
import StarterKit from "@tiptap/starter-kit";
import Link from "@tiptap/extension-link";
import TextAlign from "@tiptap/extension-text-align";
import Underline from "@tiptap/extension-underline";
import { CharacterCount } from "@tiptap/extensions";
import { useEditorState } from "@tiptap/react";

const socket = io("http://localhost:5000");

function ToolbarButton({ editor, onClick, active, title, children }) {
	return (
		<button
			type="button"
			className={`toolbar-btn ${active ? "active" : ""}`}
			title={title}
			disabled={!editor}
			onMouseDown={(event) => event.preventDefault()}
			onClick={onClick}
		>
			{children}
		</button>
	);
}

function ConflictPreview({ content }) {
	const previewEditor = useEditor({
		extensions: [
			StarterKit,
			Underline,
			Link.configure({
				openOnClick: false,
			}),
			TextAlign.configure({
				types: ["paragraph", "heading"],
			})
		],
		content: content || "",
		editable: false,
	});

	useEffect(() => {
		if (previewEditor && previewEditor.getHTML() !== content) {
			previewEditor.commands.setContent(content || "", {
				emitUpdate: false,
			});
		}
	}, [previewEditor, content]);

	return (
		<div className="conflict-preview">
			<EditorContent editor={previewEditor} />
		</div>
	);
}

function App() {

	const [documents, setDocuments] = useState([]);
	const [selectedDocument, setSelectedDocument] = useState(null);
	const [documentContents, setDocumentContents] = useState({});
	const [saveStatuses, setSaveStatuses] = useState({});
	const [conflicts, setConflicts] = useState({});

	const saveTimeout = useRef({});
	const titleTimeout = useRef({});
	const latestEdits = useRef({});
	const activeSaves = useRef({});
	const pendingSaves = useRef({});
	const documentVersions = useRef({});

	const editor = useEditor({
		extensions: [
			StarterKit,
			Underline,
			Link.configure({
				openOnClick: false
			}),
			TextAlign.configure({
				types: ["paragraph", "heading"]
			}),
			CharacterCount
		],
		content: "",
		onUpdate: ({ editor }) => {
			handleContentChange(editor.getHTML());
		}
	});

	const editorState = useEditorState({
		editor,
		selector: ({ editor }) => ({
			wordCount: editor.storage.characterCount.words(),
			characterCount: editor.storage.characterCount.characters(),
		}),
	});

	const wordCount = editorState?.wordCount ?? 0;
	const characterCount = editorState?.characterCount ?? 0;

	useEffect(() => {
		if (!editor || !selectedDocument) return;

		const content = documentContents[selectedDocument.id] || "";

		if (editor.getHTML() !== content) {
			editor.commands.setContent(content, {
				emitUpdate: false
			});
		}
	}, [editor, selectedDocument, documentContents]);

	useEffect(() => {
		socket.on("documentChanged", (data) => {
			setDocumentContents((currentContents) => ({
				...currentContents,
				[data.documentId]: data.content
			}));
		});

		socket.on("documentSaved", (data) => {
			console.log("Document save confirmed:", data);

			setDocumentContents((currentContents) => ({
				...currentContents,
				[data.documentId]: data.content
			}));
		});

		return () => {
			socket.off("documentChanged");
			socket.off("documentSaved");
		};
	}, []);


	useEffect(() => {
		fetch("http://localhost:5000/api/documents")
			.then((response) => {
				if (!response.ok) {
					throw new Error("Failed to fetch documents");
				}
				return response.json();
			})
			.then((data) => {
				setDocuments(data);

				documentVersions.current = Object.fromEntries(
					data.map((document) => [
						document.id,
						document.version
					])
				);

				const contents = {};

				data.forEach((document) => {
					contents[document.id] = document.content;
				});

				setDocumentContents(contents);

				const savedDocumentId = localStorage.getItem(
					"selectedDocumentId"
				);

				const savedDocument = data.find(
					(document) =>
						String(document.id) === savedDocumentId
				);

				if (savedDocument) {
					setSelectedDocument(savedDocument);
					socket.emit("joinDocument", savedDocument.id);
				}
			})
			.catch((error) => {
				console.error("Failed to load documents:", error);
			});
	}, []);


	useEffect(() => {
		return () => {
			clearTimeout(saveTimeout.current);
			clearTimeout(titleTimeout.current);
		};
	}, []);


	async function handleConflict(documentId, localContent) {
		try {
			const response = await fetch(
				"http://localhost:5000/api/documents"
			);

			if (!response.ok) {
				throw new Error("Failed to fetch latest documents");
			}

			const documentsFromServer = await response.json();

			const latestDocument = documentsFromServer.find(
				(document) => document.id === documentId
			);

			if (!latestDocument) {
				throw new Error("Document no longer exists");
			}

			setConflicts((currentConflicts) => ({
				...currentConflicts,
				[documentId]: {
					localContent: localContent,
					latestContent: latestDocument.content,
					latestVersion: latestDocument.version
				}
			}));

			setSaveStatuses((currentStatuses) => ({
				...currentStatuses,
				[documentId]: "Conflict detected — text preserved"
			}));

			console.log("Conflict details stored:", {
				documentId,
				localContent,
				latestContent: latestDocument.content,
				latestVersion: latestDocument.version
			});
		} catch (error) {
			console.error("Conflict recovery failed:", error);
		}
	}


	async function saveDocumentDraft(documentId, draft, { refreshVersion = false } = {}) {
		if (activeSaves.current[documentId]) {
			pendingSaves.current[documentId] = draft;
			return false;
		}

		if (conflicts[documentId]) return false;

		activeSaves.current[documentId] = true;

		try {
			setSaveStatuses((currentStatuses) => ({
				...currentStatuses,
				[documentId]: "Saving.."
			}));

			let version = documentVersions.current[documentId];

			if (refreshVersion || version == null) {
				const documentsResponse = await fetch(
					"http://localhost:5000/api/documents"
				);

				if (!documentsResponse.ok) {
					throw new Error("Failed to fetch latest documents");
				}

				const latestDocuments = await documentsResponse.json();
				const latestDocument = latestDocuments.find(
					(document) => document.id === documentId
				);

				if (!latestDocument) {
					throw new Error("Document no longer exists");
				}

				version = latestDocument.version;
			}

			const response = await fetch(
				`http://localhost:5000/api/documents/${documentId}`,
				{
					method: "PUT",
					headers: {
						"Content-Type": "application/json"
					},
					body: JSON.stringify({
						content: draft,
						version
					})
				}
			);

			if (response.status === 409) {
				await handleConflict(documentId, draft);
				return false;
			}

			if (!response.ok) {
				throw new Error("Failed to save document");
			}

			const savedDocument = await response.json();

			documentVersions.current[documentId] = savedDocument.version;

			setDocuments((currentDocuments) =>
				currentDocuments.map((document) =>
					document.id === documentId
						? {
							...document,
							version: savedDocument.version
						}
						: document
				)
			);

			setSelectedDocument((currentDocument) =>
				currentDocument?.id === documentId
					? {
						...currentDocument,
						version: savedDocument.version
					}
					: currentDocument
			);

			if (latestEdits.current[documentId] === draft) {
				setSaveStatuses((currentStatuses) => ({
					...currentStatuses,
					[documentId]: "Saved"
				}));
			}
			return true;
		} catch (error) {
			console.error("Failed to save document:", error);

			setSaveStatuses((currentStatuses) => ({
				...currentStatuses,
				[documentId]: "Save failed — draft preserved"
			}));
			return false;
		} finally {
			activeSaves.current[documentId] = false;

			const hasConflict = Boolean(conflicts[documentId]);

			if (!hasConflict && pendingSaves.current[documentId] !== undefined) {
				const pendingDraft = pendingSaves.current[documentId];
				delete pendingSaves.current[documentId];

				const newestDraft =
					latestEdits.current[documentId] ?? pendingDraft;

				if (newestDraft !== draft) {
					clearTimeout(saveTimeout.current[documentId]);

					saveTimeout.current[documentId] = setTimeout(() => {
						saveDocumentDraft(documentId, newestDraft);
					}, 700);
				}
			}
		}
	}



	function handleUseSavedVersion(documentId) {
		const conflict = conflicts[documentId];

		if (!conflict) return;

		setDocumentContents((currentContents) => ({
			...currentContents,
			[documentId]: conflict.latestContent
		}));

		setSelectedDocument((currentDocument) =>
			currentDocument?.id === documentId
				? {
					...currentDocument,
					version: conflict.latestVersion
				}
				: currentDocument
		);

		setDocuments((currentDocuments) =>
			currentDocuments.map((document) =>
				document.id === documentId
					? { ...document, version: conflict.latestVersion }
					: document
			)
		);

		setConflicts((currentConflicts) => {
			const updatedConflicts = { ...currentConflicts };
			delete updatedConflicts[documentId];
			return updatedConflicts;
		});

		setSaveStatuses((currentStatuses) => ({
			...currentStatuses,
			[documentId]: "Saved"
		}));
	}



	async function handleKeepDraft(documentId) {
		const conflict = conflicts[documentId];

		if (!conflict) return;

		const localContent = conflict.localContent;

		latestEdits.current[documentId] = localContent;

		const saved = await saveDocumentDraft(
			documentId,
			localContent,
			{ refreshVersion: true }
		);

		if (!saved) return;

		setDocumentContents((currentContents) => ({
			...currentContents,
			[documentId]: localContent
		}));

		setConflicts((currentConflicts) => {
			const updatedConflicts = { ...currentConflicts };
			delete updatedConflicts[documentId];
			return updatedConflicts;
		});

		setSaveStatuses((currentStatuses) => ({
			...currentStatuses,
			[documentId]: "Saved"
		}));
	}




	async function handleRetrySave(documentId, draft) {
		if (draft == null) return;
		if (conflicts[documentId]) return;

		latestEdits.current[documentId] = draft;

		await saveDocumentDraft(documentId, draft, {
			refreshVersion: true
		});
	}




	function handleContentChange(newContent) {
		if (!selectedDocument) return;

		const documentId = selectedDocument.id;

		latestEdits.current[documentId] = newContent;

		setSaveStatuses((currentStatuses) => ({
			...currentStatuses,
			[documentId]: "Saving.."
		}));

		setDocumentContents((currentContents) => ({
			...currentContents,
			[documentId]: newContent
		}));

		clearTimeout(saveTimeout.current[documentId]);

		saveTimeout.current[documentId] = setTimeout(() => {
			saveDocumentDraft(documentId, newContent);
		}, 700);
	}



	function handleTitleChange(event) {
		const newTitle = event.target.value;
		const documentId = selectedDocument.id;

		setSelectedDocument((currentDocument) =>
			currentDocument?.id === documentId
				? { ...currentDocument, title: newTitle }
				: currentDocument
		);

		setDocuments((currentDocuments) =>
			currentDocuments.map((document) =>
				document.id === documentId
					? { ...document, title: newTitle }
					: document
			)
		);

		clearTimeout(titleTimeout.current[documentId]);

		titleTimeout.current[documentId] = setTimeout(async () => {
			try {
				const response = await fetch(
					`http://localhost:5000/api/documents/${documentId}/title`,
					{
						method: "PATCH",
						headers: {
							"Content-Type": "application/json"
						},
						body: JSON.stringify({
							title: newTitle
						})
					}
				);

				if (!response.ok) {
					throw new Error("Failed to update title");
				}

				console.log("Title saved for document:", documentId);
			} catch (error) {
				console.error("Failed to save title:", error);
			}
		}, 700);
	}


	async function handleNewDocument() {
		try {
			const response = await fetch("http://localhost:5000/api/documents", {
				method: "POST"
			});
			const newDocument = await response.json();

			setDocuments([...documents, newDocument]);
			setDocumentContents({
				...documentContents,
				[newDocument.id]: newDocument.content
			});
			setSelectedDocument(newDocument);
		} catch (error) {
			console.error("Failed to create document:", error);
		}
	}

	async function handleDelete() {
		clearTimeout(saveTimeout.current);
		clearTimeout(titleTimeout.current);
		try {
			const response = await fetch(
				`http://localhost:5000/api/documents/${selectedDocument.id}`,
				{
					method: "DELETE"
				}
			);
			if (!response.ok) {
				throw new Error("Failed to delete document");
			}

			setDocuments(
				documents.filter(
					(document) => document.id !== selectedDocument.id
				)
			);

			setSelectedDocument(null);

			setSaveStatuses((currentStatuses) => {
				const updatedStatuses = { ...currentStatuses };
				delete updatedStatuses[selectedDocument.id];
				return updatedStatuses;
			});

		} catch (error) {
			console.error("Failed to delete document", error);
		}
	}

	function handleSetLink() {
		if (!editor) return;

		const previousUrl = editor.getAttributes("link").href || "";

		const url = window.prompt("Enter the URL:", previousUrl);

		if (url === null) return;

		if (url.trim() === "") {
			editor.chain().focus().extendMarkRange("link").unsetLink().run();
			return;
		}

		editor.chain().focus().extendMarkRange("link").setLink({
			href: url.trim()
		}).run();
	}

	return (
		<div className="app">
			<header className="header">
				<h1 className="title">Weave</h1>
			</header>

			<div className="workspace">
				<aside className="sidebar">
					<button onClick={handleNewDocument} className="new-doc-btn">+ New Document</button>

					{/* <h2 className="my-docs">My Documents</h2> */}

					<ul className="docs-list">
						{documents.map((document) => (
							<li key={document.id}>
								<button
									onClick={() => {
										setSelectedDocument(document);

										localStorage.setItem(
											"selectedDocumentId",
											String(document.id)
										);

										socket.emit("joinDocument", document.id);
									}}
									className="doc-btn"
									title={document.title}
								>
									<span className="doc-btn-title">{document.title}</span>
								</button>
							</li>
						))}
					</ul>
				</aside>

				<main className="editor">
					{selectedDocument ? (
						<>
							<div className="doc-bar">
								<div className="name-and-status">
									<input
										type="text"
										value={selectedDocument.title}
										onChange={handleTitleChange}
										className="doc-name"
									/>
									<p className="status">
										{saveStatuses[selectedDocument.id] || "Saved"}
									</p>
									{saveStatuses[selectedDocument.id] ===
										"Save failed — draft preserved" && (
											<button
												onClick={() => {
													const documentId = selectedDocument.id;
													const draft = documentContents[documentId];

													handleRetrySave(documentId, draft);
												}}
												className="retry-save-btn"
											>
												Retry Save
											</button>
										)}
								</div>
								<button onClick={handleDelete} className="del-doc-btn">
									<svg xmlns="http://www.w3.org/2000/svg" height={20} width={17.5} viewBox="0 0 448 512"><path fill="rgb(224, 6, 6)" d="M136.7 5.9L128 32 32 32C14.3 32 0 46.3 0 64S14.3 96 32 96l384 0c17.7 0 32-14.3 32-32s-14.3-32-32-32l-96 0-8.7-26.1C306.9-7.2 294.7-16 280.9-16L167.1-16c-13.8 0-26 8.8-30.4 21.9zM416 144L32 144 53.1 467.1C54.7 492.4 75.7 512 101 512L347 512c25.3 0 46.3-19.6 47.9-44.9L416 144z" /></svg>
								</button>
							</div>


							{conflicts[selectedDocument?.id] && (
								<div className="conflict-panel">
									<h3>Document conflict detected</h3>
									<p>
										Your draft and the latest saved version are different.
										Choose which version you want to keep.
									</p>

									<div className="conflict-versions">
										<div>
											<h4>Your unsaved draft</h4>
											<ConflictPreview content={conflicts[selectedDocument.id].localContent} />
										</div>

										<div>
											<h4>Latest saved version</h4>
											<ConflictPreview content={conflicts[selectedDocument.id].latestContent} />
										</div>
									</div>
									<div className="conflict-actions">
										<button
											onClick={() => handleKeepDraft(selectedDocument.id)}
											className="keep-draft-btn"
										>
											Keep My Draft
										</button>

										<button
											onClick={() => handleUseSavedVersion(selectedDocument.id)}
											className="use-saved-btn"
										>
											Use Saved Version
										</button>
									</div>
								</div>
							)}
							<div className="toolbar">
								<ToolbarButton
									editor={editor}
									title="Paragraph"
									onClick={() => editor.chain().focus().setParagraph().run()}
								>
									P
								</ToolbarButton>

								<ToolbarButton
									editor={editor}
									title="Heading 1"
									active={editor?.isActive("heading", { level: 1 })}
									onClick={() => editor.chain().focus().toggleHeading({ level: 1 }).run()}
								>
									H1
								</ToolbarButton>

								<ToolbarButton
									editor={editor}
									title="Heading 2"
									active={editor?.isActive("heading", { level: 2 })}
									onClick={() => editor.chain().focus().toggleHeading({ level: 2 }).run()}
								>
									H2
								</ToolbarButton>

								<span className="toolbar-divider" />

								<ToolbarButton
									editor={editor}
									title="Bold"
									active={editor?.isActive("bold")}
									onClick={() => editor.chain().focus().toggleBold().run()}
								>
									B
								</ToolbarButton>

								<ToolbarButton
									editor={editor}
									title="Italic"
									active={editor?.isActive("italic")}
									onClick={() => editor.chain().focus().toggleItalic().run()}
								>
									I
								</ToolbarButton>

								<ToolbarButton
									editor={editor}
									title="Underline"
									active={editor?.isActive("underline")}
									onClick={() => editor.chain().focus().toggleUnderline().run()}
								>
									U
								</ToolbarButton>

								<ToolbarButton
									editor={editor}
									title="Strikethrough"
									active={editor?.isActive("strike")}
									onClick={() => editor.chain().focus().toggleStrike().run()}
								>
									S
								</ToolbarButton>

								<ToolbarButton
									editor={editor}
									title="Insert / Edit Link"
									active={editor?.isActive("link")}
									onClick={handleSetLink}
								>
									+ Add Link
								</ToolbarButton>

								<span className="toolbar-divider" />

								<ToolbarButton
									editor={editor}
									title="Bullet List"
									active={editor?.isActive("bulletList")}
									onClick={() => editor.chain().focus().toggleBulletList().run()}
								>
									• List
								</ToolbarButton>

								<ToolbarButton
									editor={editor}
									title="Numbered List"
									active={editor?.isActive("orderedList")}
									onClick={() => editor.chain().focus().toggleOrderedList().run()}
								>
									1. List
								</ToolbarButton>

								<span className="toolbar-divider" />

								<ToolbarButton
									editor={editor}
									title="Align Left"
									active={editor?.isActive({ textAlign: "left" })}
									onClick={() => editor.chain().focus().setTextAlign("left").run()}
								>
									≡
								</ToolbarButton>

								<ToolbarButton
									editor={editor}
									title="Align Center"
									active={editor?.isActive({ textAlign: "center" })}
									onClick={() => editor.chain().focus().setTextAlign("center").run()}
								>
									☰
								</ToolbarButton>

								<ToolbarButton
									editor={editor}
									title="Align Right"
									active={editor?.isActive({ textAlign: "right" })}
									onClick={() => editor.chain().focus().setTextAlign("right").run()}
								>
									≡
								</ToolbarButton>

								<span className="toolbar-divider" />

								<ToolbarButton
									editor={editor}
									title="Undo"
									onClick={() => editor.chain().focus().undo().run()}
								>
									↶
								</ToolbarButton>

								<ToolbarButton
									editor={editor}
									title="Redo"
									onClick={() => editor.chain().focus().redo().run()}
								>
									↷
								</ToolbarButton>
							</div>

							<EditorContent
								editor={editor}
								className="editor-content"
							/>
							<div className="document-stats">
								<span>{wordCount} words</span>
								<span>{characterCount} characters</span>
							</div>
						</>
					) : (
						<div className="empty-workspace">
							<p>Select a document</p>
						</div>
					)}
				</main>
			</div>

			{/* <p className="tag">Real-time Collaborative workspace</p> */}

		</div>
	);
}

export default App;