// Model-output: Claude Opus 5.5
// Model-output: Claude Fable 5.1
/*
 * Copyright 2010-2025 Gildas Lormeau
 * contact : gildas.lormeau <at> gmail.com
 * 
 * This file is part of SingleFile.
 *
 *   The code in this file is free software: you can redistribute it and/or 
 *   modify it under the terms of the GNU Affero General Public License 
 *   (GNU AGPL) as published by the Free Software Foundation, either version 3
 *   of the License, or (at your option) any later version.
 * 
 *   The code in this file is distributed in the hope that it will be useful, 
 *   but WITHOUT ANY WARRANTY; without even the implied warranty of 
 *   MERCHANTABILITY or FITNESS FOR A PARTICULAR PURPOSE. See the GNU Affero 
 *   General Public License for more details.
 *
 *   As additional permission under GNU AGPL version 3 section 7, you may 
 *   distribute UNMODIFIED VERSIONS OF THIS file without the copy of the GNU 
 *   AGPL normally required by section 4, provided you include this license 
 *   notice and a URL through which recipients can access the Corresponding 
 *   Source.
 */

import * as cssTree from "./../vendor/css-tree.js";
import { decodeName } from "./css-identifier.ts";

const PSEUDO_ELEMENT_SYNONYMS = new Set(["after", "before", "first-letter", "first-line"]);
const SELECTOR_ARGUMENT_PSEUDO_CLASSES = new Set(["host", "host-context"]);
const SELECTOR_ARGUMENT_PSEUDO_ELEMENTS = new Set(["slotted"]);
// Blink and WebKit clamp each component at 255, Gecko at 1023, when they add up a selector
const MAX_SPECIFICITY_COMPONENT = globalThis.navigator && /\bFirefox\//.test(globalThis.navigator.userAgent) ? 1023 : 255;

interface Specificity {
	a: number;
	b: number;
	c: number;
}

export {
	computeSpecificity,
	computeMaxSpecificity,
	PSEUDO_ELEMENT_SYNONYMS
};

export type {
	Specificity
};

function computeSpecificity(selector: cssTree.CssNode, specificity: Specificity = { a: 0, b: 0, c: 0 }): Specificity {
	if (!selector || !selector.type) {
		return specificity;
	}
	switch (selector.type) {
		case "Selector":
			traverseChildren(selector.children, (child) => computeSpecificity(child, specificity));
			// clamped as the browser does, so that 300 classes tie with 256 in Chrome and never carry into the
			// ids; as the counts only grow, clamping the total gives the same as clamping each addition
			specificity.a = Math.min(specificity.a, MAX_SPECIFICITY_COMPONENT);
			specificity.b = Math.min(specificity.b, MAX_SPECIFICITY_COMPONENT);
			specificity.c = Math.min(specificity.c, MAX_SPECIFICITY_COMPONENT);
			break;

		case "IdSelector":
			specificity.a++;
			break;

		case "ClassSelector":
			specificity.b++;
			break;

		case "AttributeSelector":
			specificity.b++;
			break;

		case "TypeSelector":
			if (selector.name !== "*") {
				specificity.c++;
			}
			break;

		case "PseudoElementSelector":
			specificity.c++;
			if (SELECTOR_ARGUMENT_PSEUDO_ELEMENTS.has(decodeName(selector.name))) {
				addArgumentSpecificity(specificity, selector);
			}
			break;

		case "PseudoClassSelector": {
			const pseudoName = decodeName(selector.name);

			if (pseudoName === "where") {
				// :where() has zero specificity - do nothing
				break;
			}

			if (PSEUDO_ELEMENT_SYNONYMS.has(pseudoName)) {
				specificity.c++;
				break;
			}

			if (SELECTOR_ARGUMENT_PSEUDO_CLASSES.has(pseudoName)) {
				specificity.b++;
				addArgumentSpecificity(specificity, selector);
				break;
			}

			if (pseudoName === "is" || pseudoName === "not" || pseudoName === "has") {
				// :is(), :not(), :has() - use the max specificity from their selector list
				traverseChildren(selector.children, (child) => {
					if (child.type === "SelectorList") {
						addMaxSpecificity(specificity, getMaxSpecificityFromList(child));
					}
				});
				break;
			}

			if (pseudoName === "nth-child" || pseudoName === "nth-last-child") {
				// :nth-child() and :nth-last-child() count as one pseudo-class
				specificity.b++;

				// Plus the max specificity from their selector list (if any)
				traverseChildren(selector.children, (child) => {
					if (child.type === "Nth" && child.selector) {
						addMaxSpecificity(specificity, getMaxSpecificityFromList(child.selector));
					}
				});
				break;
			}

			// Regular pseudo-classes contribute to 'b'
			specificity.b++;
			break;
		}

		case "Combinator":
		case "Raw":
			break;
	}

	return specificity;
}

function addArgumentSpecificity(specificity: Specificity, selector: cssTree.PseudoClassSelector | cssTree.PseudoElementSelector): void {
	traverseChildren(selector.children, (child) => {
		if (child.type === "Selector") {
			addMaxSpecificity(specificity, computeSpecificity(child, { a: 0, b: 0, c: 0 }));
		}
	});
}

function addMaxSpecificity(specificity: Specificity, maxSpec: Specificity): void {
	specificity.a += maxSpec.a;
	specificity.b += maxSpec.b;
	specificity.c += maxSpec.c;
}

function traverseChildren(children: cssTree.List<cssTree.CssNode> | null, callback: (child: cssTree.CssNode) => void): void {
	if (!children) return;

	let current = children.head;
	while (current) {
		callback(current.data);
		current = current.next;
	}
}

function getMaxSpecificityFromList(selectorList: cssTree.SelectorList): Specificity {
	let maxSpec = { a: 0, b: 0, c: 0 };

	traverseChildren(selectorList.children, (selector) => {
		const spec = computeSpecificity(selector, { a: 0, b: 0, c: 0 });
		if (spec.a > maxSpec.a ||
            (spec.a === maxSpec.a && spec.b > maxSpec.b) ||
            (spec.a === maxSpec.a && spec.b === maxSpec.b && spec.c > maxSpec.c)) {
			maxSpec = spec;
		}
	});

	return maxSpec;
}

function computeMaxSpecificity(selector: cssTree.CssNode): Specificity {
	let maxSpecificity = { a: 0, b: 0, c: 0 };
	const stack = [];
	cssTree.walk(selector, {
		enter(node) {
			stack.push(node);
			if (node.type === "Selector") {
				const insideWhere = stack.some(n => n.type === "PseudoClassSelector" && n.name.toLowerCase() === "where");
				if (insideWhere) return;
				const specificity = computeSpecificity(node);
				if (specificity.a > maxSpecificity.a ||
                    (specificity.a === maxSpecificity.a && specificity.b > maxSpecificity.b) ||
                    (specificity.a === maxSpecificity.a && specificity.b === maxSpecificity.b && specificity.c > maxSpecificity.c)) {
					maxSpecificity = specificity;
				}
			}
		},
		leave() {
			stack.pop();
		}
	});
	return maxSpecificity;
}
