"use client";

import {
  isValidElement,
  useId,
  useRef,
  useState,
  type ChangeEvent,
  type ReactNode,
  type Ref,
  type SelectHTMLAttributes,
} from "react";
import { CustomSelect, type CustomSelectOption } from "./CustomSelect";

type Props = Omit<SelectHTMLAttributes<HTMLSelectElement>, "children"> & {
  /** Rótulo visível acima do campo. */
  label?: string;
  children: ReactNode;
  ref?: Ref<HTMLSelectElement>;
};

type OptionLikeProps = {
  children?: ReactNode;
  value?: string | number | readonly string[];
  disabled?: boolean;
  label?: string;
};

function textOf(node: ReactNode): string {
  if (typeof node === "string" || typeof node === "number") return String(node);
  if (Array.isArray(node)) return node.map(textOf).join("");
  if (isValidElement<{ children?: ReactNode }>(node)) return textOf(node.props.children);
  return "";
}

function collectOptions(children: ReactNode): CustomSelectOption[] {
  const result: CustomSelectOption[] = [];
  const visit = (node: ReactNode, group: { name: string; disabled?: boolean } | null) => {
    if (node === null || node === undefined || typeof node === "boolean") return;
    if (Array.isArray(node)) {
      node.forEach((child) => visit(child, group));
      return;
    }
    if (!isValidElement<OptionLikeProps>(node)) return;
    if (node.type === "option") {
      const label = textOf(node.props.children).trim();
      const value = node.props.value === undefined ? label : String(node.props.value);
      result.push({
        id: value,
        label,
        disabled: Boolean(node.props.disabled) || Boolean(group?.disabled),
        group: group ? { name: group.name } : null,
      });
      return;
    }
    if (node.type === "optgroup") {
      const groupName = String(node.props.label ?? "");
      const groupDisabled = Boolean(group?.disabled) || Boolean(node.props.disabled);
      if (groupName) visit(node.props.children, { name: groupName, disabled: groupDisabled });
      else if (group) visit(node.props.children, { ...group, disabled: groupDisabled });
      else visit(node.props.children, null);
      return;
    }
    visit(node.props.children, group);
  };
  visit(children, null);
  return result;
}

/**
 * Select do Design System: mantém a API de `<Select>` (children `<option>`, value/defaultValue,
 * onChange com evento de `<select>`, label, disabled, id e aria-label) mas renderiza o
 * `CustomSelect` em folha inferior — sem `<select>` nativo.
 */
export function Select(props: Props) {
  const { label, children, className } = props;
  const generatedId = useId();
  const controlId = props.id ?? generatedId;
  const options = collectOptions(children);
  const triggerRef = useRef<HTMLDivElement>(null);
  const [invalid, setInvalid] = useState(false);
  const controlled = props.value !== undefined;
  const [uncontrolledValue, setUncontrolledValue] = useState(() =>
    props.defaultValue !== undefined ? String(props.defaultValue) : options[0]?.id ?? "",
  );
  const value = controlled ? String(props.value ?? "") : uncontrolledValue;
  const resolvedValue = options.some((option) => option.id === value && !option.disabled) ? value : "";

  const handleChange = (next: string) => {
    if (!controlled) setUncontrolledValue(next);
    if (options.some((option) => option.id === next && !option.disabled)) setInvalid(false);
    const event = {
      target: { value: next, name: props.name ?? "" },
      currentTarget: { value: next, name: props.name ?? "" },
    } as unknown as ChangeEvent<HTMLSelectElement>;
    props.onChange?.(event);
  };

  return (
    <>
      {props.name || props.required ? (
        <input
          type="text"
          name={props.name}
          value={resolvedValue}
          required={props.required}
          disabled={props.disabled}
          form={props.form}
          tabIndex={-1}
          aria-hidden="true"
          onChange={() => {}}
          onInvalid={(event) => {
            setInvalid(true);
            triggerRef.current?.focus();
            event.preventDefault();
          }}
          className="sr-only"
        />
      ) : null}
      <CustomSelect
        mode="single"
        id={controlId}
        label={label}
        ariaLabel={props["aria-label"]}
        placeholder=""
        value={resolvedValue}
        onChange={handleChange}
        options={options}
        disabled={props.disabled}
        triggerClassName={className}
        triggerRef={triggerRef}
        ariaInvalid={invalid}
      />
    </>
  );
}
