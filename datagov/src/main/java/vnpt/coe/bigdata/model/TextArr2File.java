package vnpt.coe.bigdata.model;

import java.io.*;

public class TextArr2File {

    public static final double MEG = (Math.pow(1024, 2));
    public static void main(String[] args) throws Exception {
    }

    public static String readBuffered(String pFile) throws IOException {
        String l_return="";
        String l_sep="";
        FileReader l_FileReader=new FileReader(pFile);
        try (BufferedReader br = new BufferedReader(l_FileReader)) {

            String strCurrentLine;

            while ((strCurrentLine = br.readLine()) != null) {
                l_return+=l_sep+strCurrentLine;
                l_sep="\n";
            }

        } catch (IOException e) {
            e.printStackTrace();
        }
        return l_return;
    }

    public static void writeBuffered(String pFilePath,String pFile,String records, int bufSize) throws IOException {
        File file = null;
        File path = null;
        boolean bool = false;
        String fullPath=pFilePath+"/"+pFile;

        try
        {
            if (pFilePath!="")
            {
                // create new files
                path = new File(pFilePath);



                // tests if file exists
                bool = path.exists();

                // prints
                //System.out.println("Path exists: "+bool);

                if(bool == false)
                {
                    // delete() invoked
                    // create
                    bool = path.mkdir();

                    // print
                    //System.out.print("Directory "+pFilePath+" created? "+bool);


                }
            }
            // create new files
            file = new File(fullPath);



            // tests if file exists
            bool = file.exists();

            // prints
            //System.out.println("File exists: "+bool);

            if(bool == true)
            {
                // delete() invoked
                //file.delete();
                //System.out.println("delete() file :"+fullPath);
            }
            // create new file in the system
            else
            {
                file.createNewFile();
            }



        }
        catch(Exception e)
        {
            System.out.println("Error somewhere:"+e);
        }

        try {
            FileWriter writer = new FileWriter(file);
            BufferedWriter bufferedWriter = new BufferedWriter(writer, bufSize);

            //System.out.print("Writing buffered (buffer size: " + bufSize + ")... ");
            write(records, bufferedWriter);
        } finally {
        }
    }


    public static void writeAppendBuffered(String pFilePath,String pFile,String records) throws IOException {
        File file = null;
        File path = null;
        boolean bool = false;
        String fullPath=pFilePath+"/"+pFile;

        try
        {
            if (pFilePath!="")
            {
                // create new files
                path = new File(pFilePath);



                // tests if file exists
                bool = path.exists();

                // prints
                //System.out.println("Path exists: "+bool);

                if(bool == false)
                {
                    // delete() invoked
                    // create
                    bool = path.mkdir();

                    // print
                    //System.out.print("Directory "+pFilePath+" created? "+bool);


                }
            }
            // create new files
            file = new File(fullPath);



            // tests if file exists
            bool = file.exists();

            // prints
            //System.out.println("File exists: "+bool);

            if(bool == true)
            {
                // delete() invoked
                //file.delete();
                //System.out.println("delete() file :"+fullPath);
            }
            // create new file in the system
            else
            {
                file.createNewFile();
            }



        }
        catch(Exception e)
        {
            System.out.println("Error somewhere:"+e);
        }


        try{

            //Here true is to append the content to file
            FileWriter fw = new FileWriter(file,true);
            //BufferedWriter writer give better performance
            BufferedWriter bw = new BufferedWriter(fw);
            bw.write(records);
            //Closing BufferedWriter Stream
            bw.close();
        }catch(IOException ioe){
            System.out.println("Exception occurred:");
            ioe.printStackTrace();
        }
    }

    private static void write(String records, Writer writer) throws IOException {
        long start = System.currentTimeMillis();

        writer.write(records);

        writer.flush();
        writer.close();
        long end = System.currentTimeMillis();
        //System.out.println((end - start) / 1000f + " seconds");
    }
}