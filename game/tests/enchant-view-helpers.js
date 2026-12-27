import { workshopView } from '../verification/legacy-adventure-v3/facility-view.js';

export function withEnchantUI(data, game, item, check, transact) {
  class Element {
    constructor(tag,text=''){this.tag=tag;this.text=text;this.attrs={};this.children=[];this.events={};}
    setAttribute(k,v){this.attrs[k]=String(v);}
    set className(v){this.attrs.class=v;}
    append(...nodes){this.children.push(...nodes.map(n=>n instanceof Element?n:new Element('',String(n))));}
    replaceChildren(...nodes){this.children=[];delete this.selectedValue;this.append(...nodes);}
    addEventListener(k,v){this.events[k]=v;}
    get dataset(){return {item:this.attrs['data-item']};}
    get value(){return this.selectedValue??this.attrs.value??(this.children.find(n=>n.tag==='option'&&'selected' in n.attrs)??this.children.find(n=>n.tag==='option'))?.value??'';}
    set value(v){this.selectedValue=String(v);}
    get textContent(){return this.text+this.children.map(n=>n.textContent).join('');}
    showModal(){this.open=true;}
    close(){this.open=false;}
    querySelector(){return null;}
    click(){if(!this.disabled&&!('disabled' in this.attrs))this.events.click?.();}
    choose(value){this.value=value;this.events.change?.({target:this});}
  }
  const saved = { document: globalThis.document, Node: globalThis.Node };
  Object.assign(globalThis, { Node: Element, document: {
    createElement: t => new Element(t), createTextNode: t => new Element('', String(t)),
  } });
  try {
    let root;
    const selection = { tab: 'enchant', gear: item.uid };
    const act = transact ?? ((apply, afterSave) => {
      apply(game);
      afterSave();
      draw();
    });
    const draw = () => { root = workshopView(data, game, act, () => () => .5, selection); };
    const nodes = n => [n, ...n.children.flatMap(nodes)];
    const by = (key, value) => nodes(root).find(n => n.attrs['data-' + key] === value);
    draw();
    check({
      selection, get text() { return root.textContent; },
      field: key => by('field', key),
      effect: key => by('effect', key).click(),
      tool: name => by('enchant', name).click(),
      button: label => nodes(root).find(n => n.tag === 'button' && n.textContent === label),
    });
  } finally { Object.assign(globalThis, saved); }
}
