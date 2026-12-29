import { itemIcon } from "./item-icons.js";

// Editable combobox. A highlighted suggestion is never a selection until
// explicitly accepted. Tab, blur and Escape preserve the typed description.
export function bindCatalog(input, options, commit) {
  const field = input.parentElement;
  const toggle = field.querySelector("button");
  const list = field.querySelector('[role="listbox"]');
  let index = -1;

  function highlight(next) {
    list.children[index]?.setAttribute("aria-selected", "false");
    index = next;
    const option = list.children[index];
    if (!option) return input.removeAttribute("aria-activedescendant");
    option.setAttribute("aria-selected", "true");
    input.setAttribute("aria-activedescendant", option.id);
    option.scrollIntoView({ block: "nearest" });
  }

  function close() {
    highlight(-1);
    list.hidden = true;
    input.setAttribute("aria-expanded", "false");
    toggle.setAttribute("aria-expanded", "false");
  }

  function show(query = "") {
    highlight(-1);
    const words = query.trim().toLowerCase().split(/\s+/);
    const matches = options.filter(({ tagLabel, categoryLabel }) =>
      words.every(word => (tagLabel + " " + categoryLabel).toLowerCase().includes(word)));
    if (!matches.length) return close();
    list.replaceChildren(...matches.map(({ tagLabel, tag, category }, i) => {
      const option = document.createElement("li");
      option.id = list.id + "-" + i;
      option.setAttribute("role", "option");
      option.setAttribute("aria-selected", "false");
      option.append(itemIcon({ tag, category }, 24), tagLabel);
      return option;
    }));
    list.hidden = false;
    list.scrollTop = 0;
    const available = window.innerHeight - input.getBoundingClientRect().bottom;
    list.classList.toggle("above", available < 216 && available < input.getBoundingClientRect().top);
    input.setAttribute("aria-expanded", "true");
    toggle.setAttribute("aria-expanded", "true");
  }

  function choose(option) {
    input.value = option.textContent;
    close();
    input.focus({ preventScroll: true });
    commit();
  }

  input.addEventListener("input", () => show(input.value));
  input.addEventListener("click", () => { if (list.hidden) show(input.value); });
  input.addEventListener("change", commit);
  input.addEventListener("keydown", event => {
    if (event.isComposing) return;
    if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      event.preventDefault();
      if (list.hidden) show();
      const n = list.children.length;
      highlight(event.key === "ArrowDown" ? (index + 1) % n : index <= 0 ? n - 1 : index - 1);
    } else if (event.key === "Escape" && !list.hidden) {
      event.preventDefault();
      close();
    } else if (event.key === "Enter") {
      event.preventDefault();
      if (index >= 0) choose(list.children[index]);
      else {
        close();
        commit();
        if (input.id === "offer-input") document.querySelector("#want-input").focus();
        else document.querySelector("#primary-cta").click();
      }
    }
  });
  toggle.addEventListener("mousedown", evt => evt.preventDefault());
  toggle.addEventListener("click", () => {
    input.focus();
    if (list.hidden) show();
    else close();
  });
  list.addEventListener("mousedown", evt => evt.preventDefault());
  list.addEventListener("click", event => {
    const option = event.target.closest('[role="option"]');
    if (option) choose(option);
  });
  field.addEventListener("focusout", event => {
    if (!field.contains(event.relatedTarget)) close();
  });
  document.addEventListener("pointerdown", event => {
    if (!field.contains(event.target)) close();
  });
  return close;
}
