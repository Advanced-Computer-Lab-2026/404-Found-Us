export const REQUIRED_CREDIT_HOURS_BY_SEMESTER: Record<number, number> = {
    1: 34,
    2: 32,
    3: 33,
    4: 34,
    5: 28, //can also be 30 
    6: 24,
    7: 26,
//no 8 cause bachlor
    9: 20,
    10: 26,
};
//i took the values from the excel sheet of the requirements and added all the courses 
//and plus 6 for semester 1-4 for english and german and plus 2 for semester 5 (optional) in case of rpw
//values are minimum so the total can be more if needed (rpw)