const inputTypeButtons = Array.from(document.querySelectorAll("#input-type [role='tab']"));
const pageTrack = document.getElementById("page-track");
const pageViewport = document.getElementById("page-viewport");
const pages = Array.from(pageTrack.querySelectorAll(".page"));
const PAGE_STEP_VW = 95;
let activePageIndex = 0;

function updatePageViewportHeight() {
	const activePage = pages[activePageIndex];
	if (activePage) {
		pageViewport.style.height = `${Math.ceil(activePage.getBoundingClientRect().height)}px`;
	}
}

function selectPage(index) {
	if (index < 0 || index >= pages.length) return;

	activePageIndex = index;
	pageTrack.style.transform = `translateX(${-PAGE_STEP_VW * index}vw)`;
	pages.forEach((page, pageIndex) => {
		const isActive = pageIndex === index;
		page.setAttribute("aria-hidden", String(!isActive));
		page.inert = !isActive;
	});
	inputTypeButtons.forEach((button, buttonIndex) => {
		const isActive = buttonIndex === index;
		button.classList.toggle("selected", isActive);
		button.setAttribute("aria-selected", String(isActive));
		button.tabIndex = isActive ? 0 : -1;
	});
	updatePageViewportHeight();
}

inputTypeButtons.forEach((button, index) => {
	button.addEventListener("click", () => selectPage(index));
	button.addEventListener("keydown", event => {
		let nextIndex;
		if (event.key === "ArrowRight") nextIndex = (index + 1) % inputTypeButtons.length;
		else if (event.key === "ArrowLeft") nextIndex = (index - 1 + inputTypeButtons.length) % inputTypeButtons.length;
		else if (event.key === "Home") nextIndex = 0;
		else if (event.key === "End") nextIndex = inputTypeButtons.length - 1;
		else return;

		event.preventDefault();
		selectPage(nextIndex);
		inputTypeButtons[nextIndex].focus();
	});
});

selectPage(activePageIndex);
window.addEventListener("resize", updatePageViewportHeight);

if ("ResizeObserver" in window) {
	const pageResizeObserver = new ResizeObserver(updatePageViewportHeight);
	pages.forEach(page => pageResizeObserver.observe(page));
}
