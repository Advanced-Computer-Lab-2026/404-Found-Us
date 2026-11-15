import {
    Badge,
    Button,
    Modal,
    Paper,
    Select,
    Textarea,
    TextInput,
    createTheme,
    type MantineColorsTuple,
} from "@mantine/core";

// Color scales and tokens copied verbatim from the Figma file's "Foundations" page
// (fileKey BnLROPGCLg9IPa8RcSH8xZ, node 0:1) — Mantine 10-shade tuples.
const brand: MantineColorsTuple = [
    "#eef5ff",
    "#dcebff",
    "#c0daff",
    "#a1c7ff",
    "#85b6ff",
    "#6aa5ff",
    "#4f8ef0",
    "#3a76d6",
    "#2c5fb0",
    "#1f4785",
];

const gray: MantineColorsTuple = [
    "#f5f6f8",
    "#eceef2",
    "#e1e4ea",
    "#ced2da",
    "#b8bdc6",
    "#a9a9a9",
    "#80858e",
    "#5f646d",
    "#34373d",
    "#151515",
];

const green: MantineColorsTuple = [
    "#ebfaf1",
    "#d3f4e1",
    "#a8e8c4",
    "#7bdba5",
    "#54cf8a",
    "#3cc479",
    "#2fb36b",
    "#23955a",
    "#1b774a",
    "#145a39",
];

const orange: MantineColorsTuple = [
    "#fff6e8",
    "#ffeacb",
    "#ffd699",
    "#ffc163",
    "#fdb03b",
    "#f5a524",
    "#e0941a",
    "#c27d12",
    "#9c640d",
    "#744a09",
];

const red: MantineColorsTuple = [
    "#fff0f0",
    "#ffdcdb",
    "#ffb8b6",
    "#fc918e",
    "#f6716d",
    "#f05e5a",
    "#e04b47",
    "#c23a36",
    "#9c2d2a",
    "#74211f",
];

export const theme = createTheme({
    fontFamily: "Urbanist, sans-serif",
    headings: { fontFamily: "Urbanist, sans-serif", fontWeight: "700" },
    primaryColor: "brand",
    primaryShade: 5,
    colors: { brand, gray, green, orange, red },
    radius: { sm: "8px", md: "12px", lg: "16px", xl: "24px" },
    defaultRadius: "md",
    components: {
        Badge: Badge.extend({ defaultProps: { tt: "none", radius: "sm" } }),
        Button: Button.extend({
            defaultProps: { radius: "md" },
            styles: { root: { fontWeight: 650 } },
        }),
        Paper: Paper.extend({ defaultProps: { radius: "md" } }),
        TextInput: TextInput.extend({ defaultProps: { size: "md" } }),
        Select: Select.extend({ defaultProps: { size: "md" } }),
        Textarea: Textarea.extend({ defaultProps: { size: "md" } }),
        Modal: Modal.extend({ defaultProps: { radius: "lg", centered: true } }),
    },
});
