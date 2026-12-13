import { useState, useEffect, useRef } from "react";
import { io } from "socket.io-client";

const socket = io("http://localhost:5000");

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




	function handleContentChange(event) {
		const newContent = event.target.value;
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
								>
									{document.title}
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
											<pre>
												{conflicts[selectedDocument.id].localContent}
											</pre>
										</div>

										<div>
											<h4>Latest saved version</h4>
											<pre>
												{conflicts[selectedDocument.id].latestContent}
											</pre>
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


							<textarea
								value={documentContents[selectedDocument.id] || ""}
								onChange={handleContentChange}
								placeholder="Start writing..."
								rows={10}
								cols={60}
								className="text-area"
							/>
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